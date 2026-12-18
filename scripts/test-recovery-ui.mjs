// Isolated app entry. Only file-dialog responses and BrowserWindow visibility
// differ from a regular desktop launch. Never read or write a personal project.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {cp,mkdir,mkdtemp,readFile,readdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {createBlankProject} from '../app/core/document.mjs';
import {electronExecutable,projectEnvironment} from './platform-runtime.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)), base=path.join(root,'.local/recovery-ui');
const cases=['malformed','changed-before-launch','changed-after-open','missing-demo'];
const damaged='{"project": {"name":"未完成的记录"';
if (!process.versions.electron) {
  await mkdir(base,{recursive:true});
  const run=await mkdtemp(path.join(base,'run-'));
  console.log(path.relative(root,run));
  const results=[];
  for (const name of cases) {
    const dir=path.join(run,String(cases.indexOf(name)));
    await mkdir(dir);
    await cp(path.join(root,'app'),path.join(dir,'app'),{recursive:true});
    const main=path.join(dir,'app/main.mjs');
    const code=await readFile(main,'utf8');
    assert.ok(code.includes('new BrowserWindow('));
    await writeFile(main,code.replaceAll('new BrowserWindow(','new globalThis.RecoveryWindow('));
    await writeFile(path.join(dir,'entry.mjs'),'import '+JSON.stringify(import.meta.url)+';');
    await writeFile(path.join(dir,'package.json'),JSON.stringify({type:'module',main:'entry.mjs'}));
    const env=projectEnvironment(root,dir);
    delete env.ELECTRON_RUN_AS_NODE;
    const child=spawn(electronExecutable(root),[dir,dir],{cwd:dir,stdio:'inherit',windowsHide:true,timeout:35000,env});
    const status=await new Promise((resolve,reject)=>{
      child.on('error',reject);
      child.on('exit',code=>resolve(code??1));
    });
    const result={name,ok:status===0};
    if (status===0) {
      const runtime=path.join(dir,'.local/yuanda-runtime');
      if(name==='malformed') {
        const archives=(await readdir(runtime)).filter(s=>s.startsWith('recovery-unreadable-'));
        assert.equal(archives.length,1);
        assert.equal(await readFile(path.join(runtime,archives[0]),'utf8'),damaged);
        assert.ok(JSON.parse(await readFile(path.join(runtime,'recovery.json'),'utf8')).project);
      }
      assert.equal(await readFile(path.join(dir,'verified'),'utf8'),'done');
    }
    console.log(result);
    results.push(result);
  }
  await writeFile(path.join(run,'results.json'),JSON.stringify(results,null,2));
  if(results.some(item=>!item.ok)) process.exitCode=1;
} else {
  const dir=process.argv[2],name=cases[Number(path.basename(dir))];
  assert.equal(path.dirname(path.dirname(path.resolve(dir))),base);
  assert(cases.includes(name));
  const {app,BrowserWindow,dialog}=createRequire(import.meta.url)('electron');
  if(process.platform==='darwin') app.setActivationPolicy('prohibited');
  const runtime=path.join(dir,'.local/yuanda-runtime'), recovery=path.join(runtime,'recovery.json');
  const source=path.join(dir,'原件.yuanda'),copy=path.join(dir,'保留副本.yuanda');
  const original=createBlankProject('上次保存');
  const draft={...original,name:'我本地的修改'};
  const newer=JSON.stringify({...original,name:'其他应用保存的版本'});
  let window,destination=source;
  globalThis.RecoveryWindow=class extends BrowserWindow {
    constructor(options) {
      super({...options,show:false,webPreferences:{...options.webPreferences,offscreen:true,backgroundThrottling:false}});
      window=this;
    }
  };
  dialog.showOpenDialog=async()=>({canceled:false,filePaths:[source]});
  dialog.showSaveDialog=async()=>({canceled:false,filePath:destination});
  const js=expr=>window.webContents.executeJavaScript(expr);
  const read=()=>js('window.YuandaEditor.getState()');
  async function wait(fn,label) {
    for(let n=0;n<80;n++){if(await fn())return;await delay(50);}
    throw Error('未等到 '+label);
  }
  async function click(selector) {
    const pos=await js(`(()=>{
      const item=document.querySelector(${JSON.stringify(selector)}),r=item.getBoundingClientRect();
      const x=Math.round(r.left+r.width/2),y=Math.round(r.top+r.height/2);
      if(!item.contains(document.elementFromPoint(x,y))) throw Error('控件被遮挡 '+item.id);
      return {x,y};
    })()`);
    for (const type of ['mouseMove','mouseDown','mouseUp']) window.webContents.sendInputEvent({type,...pos,button:'left',clickCount:1});
    await delay(130);
  }
  async function verify(){
    await mkdir(runtime,{recursive:true});
    if(name==='malformed') await writeFile(recovery,damaged);
    if(name==='changed-before-launch') {
      await writeFile(source,newer);
      const savedDigest=createHash('sha256').update(JSON.stringify(original)).digest('hex');
      await writeFile(recovery,JSON.stringify({project:draft,savedDigest,filePath:source}));
    }
    await import(pathToFileURL(path.join(dir,'app/main.mjs')).href);
    await wait(()=>window&&!window.webContents.isLoading()&&js('!!window.YuandaEditor?.getState()'),'编辑器');
    window.webContents.focus();
    const visible=selector=>js(`!!document.querySelector(${JSON.stringify(selector)})?.getClientRects().length`);
    if(name==='malformed') {
      assert(await visible('#recovery-notice'));
      assert(!await visible('#first-open'));
      assert.equal(await readFile(recovery,'utf8'),damaged);
    } else if(name==='missing-demo') {
      await click('#start-example');
      await wait(()=>visible('#first-open[open] #start-error'),'开始页中的示例失败原因');
      assert.match(await js('document.querySelector("#start-error").textContent'),/示例/);
      assert.equal((await read()).project.pages[0].nodes.length,0);
      await writeFile(path.join(dir,'start-error.png'),(await window.webContents.capturePage()).toPNG());
      await click('#start-pair');
      assert.equal((await read()).project.pages.length,2);
    } else {
      if(name==='changed-before-launch') {
        assert.equal((await read()).filePath,null);
        assert.deepEqual((await read()).project,draft);
        assert(await visible('#recovery-notice'));
        await writeFile(path.join(dir,'conflict.png'),(await window.webContents.capturePage()).toPNG());
        await click('#recovery-notice button');
      } else {
        await writeFile(source,JSON.stringify(original,null,2));
        await click('#start-local');
        await wait(async()=> (await read()).filePath===source,'打开原件');
        await writeFile(source,newer);
      }
      const current=await read();
      const connection=JSON.parse(await readFile(current.agent.connectionFile,'utf8'));
      const reply=await fetch(connection.url+'/v1/save',{method:'POST',headers:{Authorization:'Bearer '+connection.token,'Content-Type':'application/json'},body:JSON.stringify({expectedRevision:current.revision})});
      assert.equal((await reply.json()).code,'FILE_CONFLICT');
      await click('#save-project');
      await wait(()=>visible('.toast.error'),'冲突消息');
      assert.equal(await readFile(source,'utf8'),newer);
      assert.equal((await read()).dirty,true);
      destination=copy;
      await click('#export-toggle');
      await click('#save-as');
      await wait(async()=> (await read()).filePath===copy,'另存成功');
      assert.equal((await read()).dirty,false);
      assert.equal(await readFile(source,'utf8'),newer);
      assert.deepEqual(JSON.parse(await readFile(copy,'utf8')),name==='changed-before-launch'?draft:original);
    }
    await delay(200);
    await writeFile(path.join(dir,'evidence.png'),(await window.webContents.capturePage()).toPNG());
    await writeFile(path.join(dir,'verified'),'done');
    window.close();
  }
  void verify().catch(error=>{console.error(name,error.message);app.exit(1);});
}
