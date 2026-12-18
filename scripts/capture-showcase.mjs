// Run with Node. Open the real editor and preview in an isolated, hidden Electron
// instance. Only the native open dialog and window visibility/size are replaced.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {cp, mkdir, mkdtemp, readFile, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {electronExecutable, projectEnvironment} from './platform-runtime.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const output = path.join(root,'.local/showcase');
const project = path.join(root,'samples/yuanda/周末放映室.yuanda');
const exported = path.join(root,'exports/周末放映室.html');
if (!process.versions.electron) {
  await mkdir(output,{recursive:true});
  const run = await mkdtemp(path.join(output,'run-'));
  await cp(path.join(root,'app'),path.join(run,'app'),{recursive:true});
  await mkdir(path.join(run,'samples/yuanda'),{recursive:true});
  await cp(project,path.join(run,'samples/yuanda/周末放映室.yuanda'));
  // Launch a package directory so Electron reads the same version as npm start.
  const pkg = JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
  await writeFile(path.join(run,'package.json'),JSON.stringify({...pkg, main:'capture.mjs'}));
  await writeFile(path.join(run,'capture.mjs'),'import '+JSON.stringify(import.meta.url)+';');
  const main = path.join(run,'app/main.mjs');
  const original = await readFile(main,'utf8');
  const instrumented = original.replaceAll('new BrowserWindow(', 'new globalThis.ShowcaseWindow(');
  assert.notEqual(instrumented, original);
  await writeFile(main,instrumented);
  const env = projectEnvironment(root,run);
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(electronExecutable(root),[run,run],{
    cwd:run, stdio:'inherit', env, windowsHide:true, timeout:60000
  });
  process.exitCode = await new Promise((resolve,reject) => {
    child.on('error',reject);
    child.on('exit',code => resolve(code ?? 1));
  });
} else {
  const {app, BrowserWindow, dialog} = createRequire(import.meta.url)('electron');
  if (process.platform === 'darwin') app.setActivationPolicy('prohibited');
  const run = process.argv[2];
  assert.equal(path.dirname(path.resolve(run)),output);
  let editor, preview;
  const errors = [];
  globalThis.ShowcaseWindow = class extends BrowserWindow {
    constructor(options) {
      const isEditor = Boolean(options.webPreferences.preload);
      super({...options,width:isEditor?1630:1216,height:isEditor?966:852,useContentSize:true,show:false,
        webPreferences:{...options.webPreferences,backgroundThrottling:false,offscreen:true}});
      if (isEditor) editor = this.webContents;
      else preview = this.webContents;
      this.webContents.on('console-message',(event,...args)=>{
        if (event.level === 'error' || args[0] === 3) errors.push(event.message ?? args[1]);
      });
    }
  };
  let cancelled = true;
  dialog.showOpenDialog = async () => ({canceled:cancelled,filePaths:cancelled?[]:[project]});
  async function wait(fn,label) {
    for (let i=0;i<200;i++) {
      if (await fn()) return;
      await delay(40);
    }
    throw Error('等待超时 '+label);
  }
  async function click(contents,selector) {
    const point = await contents.executeJavaScript(`(() => {
      const item = document.querySelector(${JSON.stringify(selector)});
      const r = item.getBoundingClientRect();
      const x=Math.round(r.left+r.width/2), y=Math.round(r.top+r.height/2);
      if (!item.contains(document.elementFromPoint(x,y))) throw Error('控件不可点击 '+item.outerHTML.slice(0,100));
      return {x,y};
    })()`);
    for (const type of ['mouseMove','mouseDown','mouseUp'])
      contents.sendInputEvent({type,...point,button:'left',clickCount:1});
    await delay(130);
  }
  const node = id => '[data-node-id="'+id+'"]';
  const text = id => preview.executeJavaScript(`document.querySelector('${node(id)}')?.textContent`);
  const show = id => preview.executeJavaScript(`!!document.querySelector('${node(id)}')?.getClientRects().length`);
  async function shoot(contents,name) {
    contents.sendInputEvent({type:'mouseMove',x:2,y:2});
    await contents.executeJavaScript('document.fonts.ready.then(()=>true)');
    await delay(350);
    const image = await contents.capturePage();
    assert(!image.isEmpty());
    await writeFile(path.join(run,name+'.png'),image.toPNG());
  }
  async function verify() {
    await import(pathToFileURL(path.join(run,'app/main.mjs')).href);
    await wait(()=>editor && !editor.isLoading() && editor.executeJavaScript('!!window.YuandaEditor?.getState()'),'编辑器');
    editor.focus();
    const landing = () => editor.executeJavaScript('!!document.querySelector("#first-open[open]")');
    await wait(landing,'从空用户目录进入开始页');
    const get = () => editor.executeJavaScript('YuandaEditor.getState()');
    const before = await get();
    assert.equal(before.project.pages[0].nodes.length,0);
    await shoot(editor,'start');
    await click(editor,'#start-local');
    await wait(landing,'取消打开仍可选择');
    assert.deepEqual((await get()).project,before.project);
    await click(editor,'#start-pair');
    await wait(async()=> (await get()).project.pages.length===2,'两页跳转示例');
    assert.equal((await get()).filePath,null);
    await click(editor,'#preview-project');
    await wait(()=>preview && !preview.isLoading() && show('starter-next'),'首页按钮');
    await click(preview,node('starter-next'));
    assert(await show('starter-back'));
    await click(preview,node('starter-back'));
    assert(await show('starter-next'));
    BrowserWindow.fromWebContents(preview).destroy();
    preview=null;
    await click(editor,'[data-desktop-menu="help"]');
    await click(editor,'[data-menu-action="start"]');
    await wait(landing,'帮助菜单重新进入');
    await click(editor,'#start-example');
    await wait(()=>editor.executeJavaScript('!!document.querySelector("#nodes [data-node-id=confirm]")'),'示例副本');
    const practice = await get();
    assert.equal(practice.filePath,null);
    assert.notEqual(practice.project.name,'周末放映室');
    assert.equal(practice.dirty,false);
    assert.equal(await editor.executeJavaScript("localStorage.getItem('yuanda.startSeen')"),'1');
    cancelled=false;
    await click(editor,'#open-project');
    await wait(()=>editor.executeJavaScript('!!document.querySelector("#nodes [data-node-id=confirm]")'),'放映室');
    await click(editor,'#zoom-value');
    await click(editor,'#nodes [data-node-id=confirm]');
    assert.deepEqual(await editor.executeJavaScript('YuandaEditor.getSelection().nodeIds'),['confirm']);
    const info = JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
    assert.equal(await editor.executeJavaScript('YuandaEditor.getState().appVersion'),info.version);
    await shoot(editor,'editor');
    await click(editor,'#preview-project');
    await wait(()=>preview && !preview.isLoading() && show('seat-C5'),'放映室预览');
    assert.equal(await readFile(fileURLToPath(preview.getURL()),'utf8'),await readFile(exported,'utf8'));
    const press = id => click(preview,node(id));
    await press('confirm');
    assert.match(await text('empty'),/请先/);
    await press('seat-C3');
    assert(await show('empty'));
    await press('seat-A1');
    assert(await show('mark-A1'));
    await press('mark-A1');
    assert(await show('empty'));
    await press('seat-E2');
    await press('seat-C5');
    assert(!(await show('mark-E2')));
    assert(await show('mark-C5'));
    assert.match(await text('selection'),/C5/);
    await shoot(preview,'preview');
    await press('confirm');
    assert.equal(await text('ticket-seat'),'C5');
    await shoot(preview,'ticket');
    await press('return');
    assert(await show('empty'));
    await press('seat-D4');
    await press('confirm');
    assert.equal(await text('ticket-seat'),'D4');
    assert.deepEqual(errors,[]);
    console.log('通过：打开工程、预览与导出一致、空选提示、已售、取消、换座、入场券与返回。',run);
  }
  void verify().then(()=>app.exit(0)).catch(error=>{console.error(error,errors,run);app.exit(1);});
}
