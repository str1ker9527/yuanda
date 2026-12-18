/** Hidden desktop roundtrip. Chromium chooses local fixtures, native save/open dialogs use isolated paths. */
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {cp,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {typeSelectOption} from './offscreen-select.mjs';
import {electronExecutable,projectEnvironment} from './platform-runtime.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),output=path.join(root,'.local/html-import');
const example='<!doctype html><meta charset="utf-8"><title>阅览室预约</title>'+
  '<style>.primary {background:#245ad0;color:#fff;border-radius:8px} input {height:44px}</style>'+
  '<form style="width:396px;padding:32px;gap:12px">'+
  '<h1 style="font-size:26px;color:#15284b">预约阅览室</h1><p>填写姓名 &amp; 邮箱，选择预约。</p>'+
  '<label for="guest">访客姓名</label><input id="guest" placeholder="输入姓名" value="小林">'+
  '<label>联系邮箱<input type="email" placeholder="name@example.invalid"></label>'+
  '<button class="primary">确认预约</button></form>';
if(!process.versions.electron){
  await mkdir(output,{recursive:true});
  const run=await mkdtemp(path.join(output,'run-'));
  await cp(path.join(root,'app'),path.join(run,'app'),{recursive:true});
  const main=path.join(run,'app/main.mjs'),code=await readFile(main,'utf8');
  assert(code.includes('new BrowserWindow('));
  await writeFile(main,code.replaceAll('new BrowserWindow(','new globalThis.ImportTestWindow('));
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
  const saved=path.join(run,'appointment.yuanda'),html=path.join(run,'appointment.html');
  let editor,preview;
  const errors=[],requests=[],checks=[];
  globalThis.ImportTestWindow=class extends BrowserWindow{
    constructor(options){
      super({...options,width:1240,height:820,show:false,useContentSize:true,
        webPreferences:{...options.webPreferences,backgroundThrottling:false,offscreen:true}});
      const wc=this.webContents;
      if(options.webPreferences.preload)editor=wc;else preview=wc;
      wc.on('console-message',e=>{if(e.level==='error')errors.push(e.message);});
      wc.session.webRequest.onBeforeRequest((details,reply)=>{
        const blocked=/^(https?|wss?|ftp):/i.test(details.url)||details.url.includes('unexpected-fixture');
        if(blocked)requests.push(details.resourceType);
        reply({cancel:blocked});
      });
    }
  };
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[saved]});
  dialog.showSaveDialog=async(_win,opt)=>({canceled:false,filePath:opt.defaultPath.endsWith('.html')?html:saved});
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
  const open=async()=>{
    await click('[data-desktop-menu="file"]');
    await click(menu('import-html-form'));
    assert(await js('!!document.querySelector("#html-import[open]")'),'应在文件菜单打开静态表单导入');
  };
  async function choose(name,content){
    const file=path.join(run,name);await writeFile(file,content);
    editor.debugger.attach('1.3');
    try{
      const {root:dom}=await editor.debugger.sendCommand('DOM.getDocument');
      const {nodeId}=await editor.debugger.sendCommand('DOM.querySelector',{nodeId:dom.nodeId,selector:'#html-import-file'});
      await editor.debugger.sendCommand('DOM.setFileInputFiles',{nodeId,files:[file]});
    }finally{editor.debugger.detach();}
    await wait(()=>js('!document.querySelector("#html-import").hasAttribute("aria-busy")'),'文件解析');
  }
  async function check(name,verify){await verify();checks.push(name);console.log('✓ '+name);}
  async function test(){
    await import(pathToFileURL(path.join(run,'app/main.mjs')).href);
    await wait(()=>editor&&!editor.isLoading()&&js('!!window.YuandaEditor?.getState()'),'编辑器');
    editor.focus();
    if(await js('!!document.querySelector("#first-open[open]")'))await click('#start-blank');
    const base=await state();
    await check('menu-preview-and-cancel',async()=>{
      await open();
      await choose('source.html',example);
      assert(await js('!document.querySelector("#html-import-apply").disabled'));
      assert.match(await js('document.querySelector("#html-import").innerText'),/访客姓名/);
      assert.equal((await state()).revision,base.revision);
      await shot('mapping');
      await click('#html-import-cancel');
      assert.deepEqual((await state()).project,base.project);
    });
    await check('static-only-safe-fallback-and-rejections',async()=>{
      await open();
      const suspicious='<script>window.unexpectedFixture=true</script>'+
        '<link rel="stylesheet" href="unexpected-fixture.css">'+
        '<style>@import url(unexpected-fixture.css);label{background:url(unexpected-fixture.png)}</style>'+
        '<form action="unexpected-fixture.html"><img src="unexpected-fixture.png">'+
        '<iframe src="unexpected-fixture.html"></iframe><label>姓名</label>'+
        '<input type="password" value="reserved"><input type="hidden" value="reserved">'+
        '<input placeholder="昵称" onfocus="window.unexpectedFixture=true">'+
        '<button onclick="window.unexpectedFixture=true">提交</button></form>';
      await choose('fallback.htm',suspicious);
      const warning=await js('document.querySelector("#html-import-notes").innerText');
      for(const word of ['脚本','外部','提交','密码'])assert(warning.includes(word),word+'应明确标为未恢复');
      assert.equal(await js('!!window.unexpectedFixture'),false);
      assert.equal(await js('document.querySelectorAll("#html-import-preview :is(img,script,style,iframe,form,[onfocus],[onclick])").length'),0);
      assert.doesNotMatch(await js('document.querySelector("#html-import-preview").innerHTML'),/reserved|unexpected-fixture/);
      assert.deepEqual(requests,[]);
      await shot('unsupported');
      for(const [name,data,expected] of [
        ['invalid.txt',example,/html/],['multiple.html','<form></form><form></form>',/一张/],
        ['empty.html','<script>window.unexpectedFixture=true</script>',/没有找到/],
        ['binary.htm',Buffer.from([0xff,0xff]),/UTF-8/],['large.html','x'.repeat(524289),/512/]
      ]){
        await choose(name,data);
        assert(await js('document.querySelector("#html-import-apply").disabled'));
        assert.match(await js('document.querySelector("#html-import-status").innerText'),expected);
      }
      assert.equal((await state()).revision,base.revision);
      await click('#html-import-cancel');
    });
    await check('reject-stale-preview-preserve-human-edit',async()=>{
      await open();
      await choose('source.html',example);
      assert(await js("YuandaEditor.command([{type:'renameProject',name:'手动保留的标题'}],'修改标题')"));
      const prior=await state();
      await click('#html-import-apply');
      assert.match(await js('document.querySelector("#html-import-status").innerText'),/工程已变化/);
      assert.deepEqual((await state()).project,prior.project);
      assert(await js('document.querySelector("#html-import-apply").disabled'));
      await shot('conflict');
      await click('#html-import-cancel');
    });
    let page;
    await check('independent-page-one-undo-and-redo',async()=>{
      const prior=await state();
      await open();
      await choose('source.html',example);
      await click('#html-import-apply');
      const after=await state();
      assert.equal(after.revision,prior.revision+1);
      assert.deepEqual(after.project.pages.slice(0,-1),prior.project.pages);
      page=after.project.pages.at(-1);
      assert.equal(page.name,'阅览室预约');
      assert.equal(await js('YuandaEditor.getPage().id'),page.id);
      assert.deepEqual(page.nodes.map(n=>n.type),['text','text','text','input','text','input','button']);
      assert(page.nodes.every(n=>n.interactions.length===0));
      await click('#undo');assert.deepEqual((await state()).project,prior.project);
      await click('#redo');assert.deepEqual((await state()).project,after.project);
      await js('YuandaEditor.openPage('+JSON.stringify(page.id)+');void 0');
    });
    await check('static-style-layout-label-and-initial-values',async()=>{
      const [heading,intro,label,guest,emailLabel,email,submit]=page.nodes;
      assert.equal(heading.style.fontSize,26);
      assert.equal(heading.style.color,'#15284b');
      assert.equal(intro.text,'填写姓名 & 邮箱，选择预约。');
      assert.equal(label.text,'访客姓名');
      assert.equal(guest.value,'小林');assert.equal(guest.text,'输入姓名');
      assert.equal(guest.width,396);assert.equal(guest.height,44);
      assert.equal(guest.x,32);assert.equal(guest.y,label.y+label.height+12);
      assert.equal(emailLabel.text,'联系邮箱');
      assert.equal(email.inputType,'email');assert.equal(email.text,'name@example.invalid');
      assert.equal(submit.style.fill,'#245ad0');assert.equal(submit.style.color,'#ffffff');assert.equal(submit.style.radius,8);
      await shot('editable');
    });
    const [, , label,guest,,,submit]=page.nodes;
    const nodeState=async id=>(await state()).project.pages.at(-1).nodes.find(n=>n.id===id);
    await check('pending-inline-edit-and-manual-move',async()=>{
      await js('YuandaEditor.editText('+JSON.stringify(label.id)+');void 0');
      await delay(90);editor.selectAll();await delay(80);await editor.insertText('预约人姓名');
      await js('YuandaHtmlImport.open()');
      assert.equal((await nodeState(label.id)).text,'预约人姓名');
      await click('#html-import-cancel');
      await click('#nodes '+selector(guest.id));
      for(const type of ['keyDown','keyUp'])editor.sendInputEvent({type,keyCode:'Right'});
      await wait(async()=> (await nodeState(guest.id)).x>guest.x,'单独移动输入框');
      assert.equal((await nodeState(submit.id)).x,submit.x);
    });
    async function button(container,label){
      const found=await js('(()=>{const item=[...document.querySelectorAll('+JSON.stringify(container+' button')+')].find(b=>b.textContent==='+JSON.stringify(label)+');if(!item)return false;item.dataset.importTest="target";item.scrollIntoView({block:"center"});return true;})()');
      assert(found,'按钮应存在 '+label);
      await delay(100);await click('[data-import-test="target"]');
      await js('document.querySelector("[data-import-test]")?.removeAttribute("data-import-test");void 0');
    }
    await check('author-new-click-action-through-inspector',async()=>{
      await click('#nodes '+selector(submit.id));
      await click('[data-panel-tab="interactions"]');
      const pane='#interactions-panel-content';
      await typeSelectOption(editor,pane+' [aria-label="触发事件"]','click');
      await button(pane,'添加条件分支');await button(pane,'添加动作');
      await click('dialog[open] .expression-value');
      await click('.expression-dialog[open] [aria-label="固定值"]');
      editor.selectAll();await delay(100);await editor.insertText('已预约');
      await button('.expression-dialog[open]','使用此设置');
      await button('dialog[open]','保存动作');
      const action=(await nodeState(submit.id)).interactions[0].actions[0];
      assert.equal(action.type,'setText');assert.equal(action.value,'已预约');
      await shot('authored');
    });
    await check('save-as-reopen-and-export',async()=>{
      const before=(await state()).project;
      await click('[data-desktop-menu="file"]');await click(menu('save-as'));
      await wait(async()=> (await state()).filePath===saved,'另存为');
      await click('#new-project');await wait(async()=> (await state()).project.id!==before.id,'切换工程');
      await click('#open-project');await wait(async()=> (await state()).filePath===saved,'重开工程');
      assert.deepEqual((await state()).project,before);
      await click('[data-desktop-menu="file"]');await click(menu('export-html'));
      await wait(()=>readFile(html).then(()=>true,()=>false),'导出 HTML');
      await wait(()=>js('document.querySelector("#message-dialog").open'),'导出反馈');
      assert.match(await js('document.querySelector("#dialog-title").innerText'),/HTML 已导出/);
      await click('#dialog-close');
    });
    async function replay(wc,name){
      await wait(()=>!wc.isLoading()&&wc.executeJavaScript('!!document.querySelector("#pages")'),name);
      wc.focus();
      await typeSelectOption(wc,'#pages',page.id);
      const text=id=>wc.executeJavaScript('document.querySelector('+JSON.stringify(selector(id))+')?.textContent');
      assert.equal(await text(label.id),'预约人姓名');
      assert.equal(await text(submit.id),'确认预约');
      const field=selector(guest.id)+' input';
      await click(field,wc);wc.selectAll();await delay(100);await wc.insertText('小叶');
      await click(selector(submit.id),wc);
      assert.equal(await text(submit.id),'已预约');
      assert.equal(await wc.executeJavaScript('document.querySelector('+JSON.stringify(field)+').value'),'小叶');
      await shot(name,wc);
    }
    await check('preview-and-independent-offline-html',async()=>{
      await click('#preview-project');await wait(()=>preview,'应用预览');
      await replay(preview,'preview');
      const standalone=new BrowserWindow({show:false,width:1160,height:820,webPreferences:{sandbox:true,offscreen:true,backgroundThrottling:false}});
      await standalone.loadFile(html);
      await replay(standalone.webContents,'offline');
      standalone.destroy();
    });
    await check('reimport-creates-distinct-copy-preserving-authored-page',async()=>{
      editor.focus();
      const prior=(await state()).project;
      await open();await choose('source.html',example);await click('#html-import-apply');
      const {project}=await state(),copy=project.pages.at(-1);
      assert.deepEqual(project.pages.slice(0,-1),prior.pages);
      assert.notEqual(copy.id,page.id);
      assert.notEqual(copy.name,page.name,'同名导入副本应有独立名称');
      assert(!copy.nodes.some(n=>page.nodes.some(old=>n.id===old.id)));
      assert.equal(copy.nodes[2].text,'访客姓名');
      await click('#undo');assert.deepEqual((await state()).project,prior);
    });
    await check('fallback-contains-only-native-static-data',async()=>{
      const prior=(await state()).project;
      await open();await choose('fallback.htm',await readFile(path.join(run,'fallback.htm')));await click('#html-import-apply');
      const copy=(await state()).project.pages.at(-1);
      assert.deepEqual(copy.nodes.map(n=>n.type),['text','input','button']);
      assert.doesNotMatch(JSON.stringify(copy),/unexpected|reserved|onclick|onfocus|@import|url\(/i);
      assert(copy.nodes.every(n=>n.interactions.length===0));
      await click('#undo');assert.deepEqual((await state()).project,prior);
    });
    await check('revision-race-between-confirmation-and-command',async()=>{
      await open();await choose('source.html',example);
      const prior=await state();
      // Interleave a real, separate editor transaction just before the queued write.
      await js("(()=>{const E=YuandaEditor,command=E.command;E.command=(...args)=>{E.command=command;command([{type:'renameProject',name:'最后一刻修改'}],'修改工程名');return command(...args)}})()");
      await click('#html-import-apply');
      await wait(()=>js('document.querySelector("#html-import-status").textContent.includes("未能写入")'),'拒绝过期提交');
      const after=await state();
      assert.equal(after.revision,prior.revision+1);
      assert.equal(after.project.name,'最后一刻修改');
      assert.deepEqual(after.project.pages,prior.project.pages);
      await click('#html-import-cancel');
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
