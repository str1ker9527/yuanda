/** Hidden desktop integration. The isolated app has no OCR or model executables. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createRequire,syncBuiltinESMExports} from 'node:module';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {electronExecutable,projectEnvironment} from './platform-runtime.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),output=path.join(root,'.local/assisted-editing');
const doubles={
  'screenshot.mjs':'export const readScreenshot=globalThis.testScreenshot;',
  'selection-assistant.mjs':'export const rewrite=globalThis.testRewrite;'
};
if(!process.versions.electron){
  await mkdir(output,{recursive:true});
  const run=await mkdtemp(path.join(output,'run-'));
  const appDir=path.join(root,'app');
  // Do not copy either provider, even momentarily. Abort if their import paths change.
  await cp(appDir,path.join(run,'app'),{recursive:true,filter:file=>!Object.hasOwn(doubles,path.relative(appDir,file))});
  for(const [name,stub] of Object.entries(doubles))await writeFile(path.join(run,'app',name),stub,{flag:'wx'});
  const main=path.join(run,'app/main.mjs'),code=await readFile(main,'utf8');
  for(const name of Object.keys(doubles))assert(code.includes("from './"+name+"'"));
  assert(code.includes('new BrowserWindow('));
  await writeFile(main,code.replaceAll('new BrowserWindow(','new globalThis.AssistedTestWindow('));
  const pkg=JSON.parse(await readFile(path.join(root,'package.json')));
  await writeFile(path.join(run,'package.json'),JSON.stringify({...pkg,main:'test.mjs'}));
  await writeFile(path.join(run,'test.mjs'),'import '+JSON.stringify(import.meta.url));
  const env=projectEnvironment(root,run);delete env.ELECTRON_RUN_AS_NODE;
  console.log(run);
  const child=spawn(electronExecutable(root),[run,run],{cwd:run,stdio:'inherit',windowsHide:true,env,timeout:90000});
  process.exitCode=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',code=>resolve(code??1));});
}else{
  const {app,dialog,BrowserWindow}=createRequire(import.meta.url)('electron');
  if(process.platform==='darwin')app.setActivationPolicy('prohibited');
  const run=process.argv[2];
  assert.equal(path.dirname(path.resolve(run)),output);
  let editor,offline=false,sends=0;
  // Fail closed even if a provider is accidentally wired through another module.
  const processes=createRequire(import.meta.url)('node:child_process');
  for(const method of ['spawn','exec','execFile','fork','spawnSync','execSync','execFileSync']){
    processes[method]=()=>{throw Error('No external processes in this test');};
  }
  syncBuiltinESMExports();
  globalThis.testScreenshot=async()=>{
    const bytes=await readFile(path.join(root,'samples/forms/预约工作坊.png'));
    const lines=[['预约工作坊',50,57,160,30],['姓名',50,127,42,19],['请输入姓名',70,180,102,19],
      ['所属团队',50,245,80,19],['确认预约',244,390,81,20]].map(([text,x,y,w,h],i)=>
      [text,i===1?.6:.99,{origin:{x:x/570,y:1-(y+h)/515},size:{width:w/570,height:h/515}}]);
    return {src:'data:image/png;base64,'+bytes.toString('base64'),lines};
  };
  globalThis.testRewrite=async(text,instruction)=>{
    sends++;assert.equal(text,'确认预约');assert.equal(instruction,'更简洁');
    if(offline)throw Error('离线测试');
    return '立即预约';
  };
  const errors=[],requests=[],checks=[];
  globalThis.AssistedTestWindow=class extends BrowserWindow{
    constructor(options){
      super({...options,width:1240,height:820,show:false,useContentSize:true,
        webPreferences:{...options.webPreferences,backgroundThrottling:false,offscreen:true}});
      const wc=this.webContents;
      if(options.webPreferences.preload)editor=wc;
      wc.on('console-message',e=>{if(e.level==='error')errors.push(e.message);});
      wc.session.webRequest.onBeforeRequest((details,reply)=>{
        const blocked=/^(https?|wss?|ftp):/i.test(details.url);
        if(blocked)requests.push(details.resourceType);
        reply({cancel:blocked});
      });
    }
  };
  dialog.showOpenDialog=async()=>{throw Error('Unexpected native file dialog');};
  const js=code=>editor.executeJavaScript(code);
  const state=()=>js('YuandaEditor.getState()');
  const menu=id=>'[data-menu-action="'+id+'"]';
  const selector=id=>'[data-node-id="'+id+'"]';
  async function wait(condition,label){
    for(let i=0;i<120;i++){if(await condition())return;await delay(35);}
    throw Error('等待超时 '+label);
  }
  async function click(target,wc=editor){
    const pos=await wc.executeJavaScript('(()=>{const n=document.querySelector('+JSON.stringify(target)+');if(!n)return null;const r=n.getBoundingClientRect(),x=Math.round(r.x+r.width/2),y=Math.round(r.y+r.height/2);return n.contains(document.elementFromPoint(x,y))?{x,y}:null})()');
    assert(pos,'入口应可见且未遮挡 '+target);
    for(const type of ['mouseMove','mouseDown','mouseUp'])wc.sendInputEvent({type,...pos,button:'left',clickCount:1});
    await delay(140);
  }
  async function shot(name,wc=editor){
    await delay(210);
    const image=await wc.capturePage();assert(!image.isEmpty());
    await writeFile(path.join(run,name+'.png'),image.toPNG());
  }
  async function check(name,verify){await verify();checks.push(name);console.log('✓ '+name);}
  async function test(){
    for(const [name,stub] of Object.entries(doubles))assert.equal(await readFile(path.join(run,'app',name),'utf8'),stub);
    await import(pathToFileURL(path.join(run,'app/main.mjs')).href);
    await wait(()=>editor&&!editor.isLoading()&&js('!!window.YuandaEditor?.getState()'),'编辑器');
    editor.focus();
    if(await js('!!document.querySelector("#first-open[open]")'))await click('#start-blank');
    const base=await state();
    let page,button;
    await check('screenshot-review-native-controls-and-single-undo',async()=>{
      await click('[data-desktop-menu="file"]');await click(menu('import-screenshot'));
      await wait(()=>js('!!document.querySelector("#shot-add:enabled")'),'识别结果');
      assert.deepEqual(await js("Array.from(document.querySelectorAll('.shot-fields select'),n=>n.value)"),
        ['text','text','input','text','input','button']);
      assert.match(await js("document.querySelector('.shot-fields').innerText"),/核对文字/);
      await click('#shot-review [aria-label="第 2 项文字"]');
      editor.selectAll();await delay(100);await editor.insertText('访客姓名');
      assert.equal((await state()).revision,base.revision);
      await shot('review');await click('#shot-add');
      const after=await state();page=after.project.pages.at(-1);button=page.nodes.at(-1);
      assert.equal(after.revision,base.revision+1);
      assert.deepEqual(page.nodes.map(n=>n.text),['预约工作坊','访客姓名','请输入姓名','所属团队','','确认预约']);
      assert(page.nodes.every(n=>!n.locked&&!n.src&&!n.interactions.length&&!n.value));
      await click('#undo');assert.deepEqual((await state()).project,base.project);
      await click('#redo');assert.deepEqual((await state()).project,after.project);
      await js('YuandaEditor.openPage('+JSON.stringify(page.id)+');void 0');
      await click('#nodes '+selector(page.nodes[2].id));
      for(const type of ['keyDown','keyUp'])editor.sendInputEvent({type,keyCode:'Right'});
      await wait(async()=> (await state()).project.pages.at(-1).nodes[2].x>page.nodes[2].x,'单独移动输入框');
    });
    async function suggest(){
      await click('#nodes '+selector(button.id));await click('[data-desktop-menu="edit"]');
      await click(menu('assistant-selection'));
      await click('#selection-assistant textarea');await editor.insertText('更简洁');
      await click('#rewrite-send');
      await wait(()=>js('!!document.querySelector("#rewrite-send:enabled")'),'收到回复');
    }
    const note=()=>js("document.querySelector('#selection-assistant [role=status]').innerText");
    await check('one-confirmed-text-change-one-undo',async()=>{
      const before=await state();
      await suggest();
      assert.equal(await js("document.querySelector('.rewrite-result').innerText"),'立即预约');
      assert.deepEqual((await state()).project,before.project);
      await shot('suggestion');await click('#rewrite-apply');
      const expected=structuredClone(before.project);
      expected.pages.at(-1).nodes.at(-1).text='立即预约';
      assert.deepEqual((await state()).project,expected);
      await click('#undo');assert.deepEqual((await state()).project,before.project);
    });
    await check('stale-confirmation-rejected',async()=>{
      await suggest();
      assert(await js("YuandaEditor.command([{type:'renameProject',name:'保留的手改'}],'人工改名')"));
      const current=await state();
      await click('#rewrite-apply');
      assert.match(await note(),/变化/);assert.deepEqual((await state()).project,current.project);
      await click('#rewrite-close');
    });
    await check('offline-remains-manually-editable',async()=>{
      offline=true;
      const before=await state();await suggest();assert.match(await note(),/离线测试/);
      assert.equal((await state()).revision,before.revision);await click('#rewrite-close');
      await click('#nodes '+selector(button.id));
      for(const type of ['keyDown','keyUp'])editor.sendInputEvent({type,keyCode:'Right'});
      await wait(async()=> (await state()).project.pages.at(-1).nodes.at(-1).x>button.x,'离线编辑');
      assert.equal(sends,3);
    });
    assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
    await writeFile(path.join(run,'result.json'),JSON.stringify({checks,errors,requests},null,2));
  }
  void test().then(()=>app.exit(0)).catch(async error=>{
    console.error(error,errors,requests);
    if(editor&&!editor.isDestroyed())await shot('failure').catch(()=>{});
    app.exit(1);
  });
}
