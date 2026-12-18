// Real editor, preview and standalone HTML in a temporary, offscreen Electron app.
// Only window visibility/size and native file chooser responses are substituted.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {cp, mkdir, mkdtemp, readFile, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {electronExecutable,projectEnvironment} from './platform-runtime.mjs';
import {typeSelectOption,selectAllText} from './offscreen-select.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const output = path.join(root,'.local/fidelity');
const sample = '周末放映室.yuanda';
if (!process.versions.electron) {
  await mkdir(output,{recursive:true});
  const run = await mkdtemp(path.join(output,'run-'));
  console.log(path.relative(root,run));
  await cp(path.join(root,'app'),path.join(run,'app'),{recursive:true});
  await mkdir(path.join(run,'samples/yuanda'),{recursive:true});
  await cp(path.join(root,'samples/yuanda',sample),path.join(run,'samples/yuanda',sample));
  const pkg = JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
  await writeFile(path.join(run,'package.json'),JSON.stringify({...pkg,main:'test.mjs'}));
  await writeFile(path.join(run,'test.mjs'),'import '+JSON.stringify(import.meta.url)+';');
  const main = path.join(run,'app/main.mjs');
  const source = await readFile(main,'utf8');
  const instrumented = source.replaceAll('new BrowserWindow(', 'new globalThis.FidelityWindow(');
  assert.notEqual(source,instrumented);
  await writeFile(main,instrumented);
  const env = projectEnvironment(root,run);
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(electronExecutable(root),[run,run],{cwd:run,stdio:'inherit',env,windowsHide:true,timeout:90000});
  process.exitCode = await new Promise((resolve,reject)=>{
    child.on('error',reject);
    child.on('exit',code=>resolve(code ?? 1));
  });
} else {
  const {app,BrowserWindow,dialog} = createRequire(import.meta.url)('electron');
  if (process.platform==='darwin') app.setActivationPolicy('prohibited');
  const run = process.argv[2];
  assert.equal(path.dirname(path.resolve(run)),output);
  const artifacts = path.join(run,'artifacts');
  const errors = [], checks = [];
  let editor,preview,nextSave,nextOpen;
  const observe = contents => contents.on('console-message',(event,...args)=>{
    if(event.level==='error'||args[0]===3) errors.push(event.message ?? args[1]);
  });
  const dimensions = isEditor => ({width:isEditor?1640:1216,height:isEditor?974:852,useContentSize:true,show:false});
  globalThis.FidelityWindow = class extends BrowserWindow {
    constructor(options) {
      const isEditor = Boolean(options.webPreferences.preload);
      super({...options,...dimensions(isEditor),webPreferences:{...options.webPreferences,backgroundThrottling:false,offscreen:true}});
      if (isEditor) editor=this.webContents;
      else preview=this.webContents;
      observe(this.webContents);
    }
  };
  dialog.showSaveDialog = async()=>({canceled:!nextSave,filePath:nextSave});
  dialog.showOpenDialog = async()=>({canceled:!nextOpen,filePaths:nextOpen?[nextOpen]:[]});
  async function wait(fn,label) {
    for(let n=0;n<100;n++){ if(await fn()) return; await delay(50); }
    throw Error('未等到 '+label);
  }
  async function click(contents,selector,count=1) {
    contents.focus();
    const p = await contents.executeJavaScript(`(()=>{
      const item=document.querySelector(${JSON.stringify(selector)});
      if(!item) throw Error('控件不存在 '+${JSON.stringify(selector)});
      item.scrollIntoView({block:'nearest',inline:'nearest'});
      const r=item.getBoundingClientRect(),x=Math.round(r.left+r.width/2),y=Math.round(r.top+r.height/2);
      if(!item.contains(document.elementFromPoint(x,y))) throw Error('控件被遮挡 '+item.outerHTML.slice(0,100));
      return {x,y};
    })()`);
    contents.sendInputEvent({type:'mouseMove',...p});
    for(let i=1;i<=count;i++)for(const type of ['mouseDown','mouseUp'])
      contents.sendInputEvent({type,...p,button:'left',clickCount:i});
    await delay(120);
  }
  async function key(keyCode,modifiers=[]) {
    for (const type of ['keyDown','keyUp']) editor.sendInputEvent({type,keyCode,modifiers});
    await delay(70);
  }
  async function theme(value) {
    await click(editor,'#workspace-settings');
    const selector='#navigation-settings select[aria-label="编辑器外观"]';
    if(process.platform==='darwin') await typeSelectOption(editor,selector,value);
    else {
      await click(editor,selector);
      await key(value==='dark'?'End':'Home');
      await key('Return');
    }
    await wait(async()=>await editor.executeJavaScript('document.documentElement.dataset.editorTheme')===value,'切换编辑器主题');
    await click(editor,'#navigation-settings .navigation-setting-footer button:last-child');
  }
  const file = name => path.join(artifacts,name);
  const get = ()=>editor.executeJavaScript('window.YuandaEditor.getState()');
  const node = id=>'[data-node-id="'+id+'"]';
  const level = value=>'[data-fidelity="'+value+'"]';
  async function switchMode(mode) {
    await click(editor,level(mode));
    await wait(()=>editor.executeJavaScript('!!document.querySelector('+JSON.stringify(level(mode)+'[aria-pressed=true]')+')'),'工具栏更新 '+mode);
    await wait(async()=>((await get()).project.fidelity??'high')===mode,mode);
  }
  async function picture(web,name) {
    web.sendInputEvent({type:'mouseMove',x:2,y:2});
    await web.executeJavaScript('document.fonts.ready.then(()=>true)');
    await delay(250);
    const image = await web.capturePage();
    assert(!image.isEmpty());
    await writeFile(file(name+'.png'),image.toPNG());
  }
  async function visual(web,scope='') {
    return web.executeJavaScript(`(()=>{
      const el=document.querySelector(${JSON.stringify(scope+node('confirm'))});
      return {radius:getComputedStyle(el).borderTopLeftRadius,fill:el.querySelector('.yuanda-style-decoration>path').getAttribute('fill')};
    })()`);
  }
  async function exercise(web,mode,expected,shots=false) {
    await wait(()=>!web.isLoading()&&web.executeJavaScript('!!document.querySelector("[data-node-id=seat-A1]")'),'选座页');
    const text = id=>web.executeJavaScript('document.querySelector('+JSON.stringify(node(id))+')?.textContent');
    const visible = id=>web.executeJavaScript('!!document.querySelector('+JSON.stringify(node(id))+')?.getClientRects().length');
    assert.deepEqual(await visual(web),expected,mode+' 档网页样式应与画布一致');
    await click(web,node('confirm'));
    assert.match(await text('empty'),/请先/);
    await click(web,node('seat-A3'));
    assert(await visible('empty'));
    await click(web,node('seat-A1'));
    assert(await visible('mark-A1'));
    await click(web,node('mark-A1'));
    assert(await visible('empty'));
    await click(web,node('seat-C5'));
    assert.match(await text('selection'),/C5/);
    if(shots) await picture(web,mode+'-map');
    await click(web,node('confirm'));
    assert.equal(await text('ticket-seat'),'C5');
    if(shots) await picture(web,mode+'-ticket');
    await click(web,node('return'));
    assert(await visible('empty'));
    await click(web,node('seat-D4'));
    await click(web,node('confirm'));
    assert.equal(await text('ticket-seat'),'D4');
  }
  async function verify() {
    await mkdir(artifacts);
    await import(pathToFileURL(path.join(run,'app/main.mjs')).href);
    await wait(()=>editor&&!editor.isLoading()&&editor.executeJavaScript('!!document.querySelector("#first-open[open]")'),'开始页');
    await click(editor,'#start-example');
    await wait(()=>editor.executeJavaScript('!!document.querySelector("#nodes [data-node-id=confirm]")'),'放映室副本');
    const original=(await get()).project;
    assert.equal(original.pages.length,2);
    assert.equal((await get()).filePath,null);
    assert.ok(await editor.executeJavaScript('!!document.querySelector(\'[data-fidelity="high"][aria-pressed="true"]\')'),'高保真默认选中');
    const high = await visual(editor,'#nodes ');
    await switchMode('low');
    assert.deepEqual((await get()).project,{...original,fidelity:'low'});
    const low = await visual(editor,'#nodes ');
    assert.notEqual(low.fill,high.fill);
    assert.equal(low.radius,'0px');
    await switchMode('medium');
    const medium = await visual(editor,'#nodes ');
    assert.equal(new Set([medium.fill,high.fill,low.fill]).size,3);
    await click(editor,'#undo');
    assert.deepEqual((await get()).project,{...original,fidelity:'low'});
    await click(editor,'#redo');
    assert.deepEqual((await get()).project,{...original,fidelity:'medium'});
    await switchMode('high');
    assert.deepEqual((await get()).project,original);
    assert.deepEqual(await visual(editor,'#nodes '),high);
    checks.push({name:'三档外观、撤销重做与切回整份工程相等',high,low,medium});
    await switchMode('low');
    const themeStart = await get();
    await theme('dark');
    assert.ok(await editor.executeJavaScript('!!document.querySelector(".desktop-quick-actions #undo") && !!document.querySelector(".desktop-quick-actions #redo")'),'切主题后历史操作仍在顶部');
    assert.deepEqual(await visual(editor,'#nodes '),low);
    await picture(editor,'low-dark');
    await theme('light');
    assert.equal((await get()).revision,themeStart.revision);
    assert.deepEqual((await get()).project,themeStart.project);
    checks.push({name:'深浅主题切换不改档位、工程或修订'});
    for (const mode of ['low','medium','high']) {
      await switchMode(mode);
      const expected = await visual(editor,'#nodes ');
      await picture(editor,mode+'-editor');
      await click(editor,'#preview-project');
      await wait(()=>preview&&!preview.isLoading(),'打开预览窗口');
      await exercise(preview,mode,expected,true);
      const previewHtml = await readFile(fileURLToPath(preview.getURL()));
      BrowserWindow.fromWebContents(preview).destroy();
      preview=null;
      nextSave = file(mode+'.html');
      await click(editor,'#export-toggle');
      await click(editor,'#export-html');
      await wait(()=>editor.executeJavaScript('!!document.querySelector("#message-dialog[open]")'),'HTML 导出结果');
      assert.equal(await editor.executeJavaScript('document.querySelector("#dialog-title").textContent'),'HTML 已导出');
      await click(editor,'#dialog-ok');
      assert((await readFile(nextSave)).equals(previewHtml),'导出网页与预览应逐字节相同');
      const offline = new BrowserWindow({...dimensions(false),webPreferences:{sandbox:true,contextIsolation:true,offscreen:true,backgroundThrottling:false}});
      observe(offline.webContents);
      await offline.loadFile(nextSave);
      await exercise(offline.webContents,mode,expected);
      offline.destroy();
      assert.deepEqual((await get()).project,mode==='high'?original:{...original,fidelity:mode});
      checks.push({name:mode+' 编辑器与实际预览、独立 HTML 一致，选座与换座正常',bytes:previewHtml.length});
    }
    // Edit the real text and authored fill in low mode. Switch before blurring each field.
    await switchMode('low');
    await click(editor,'#nodes '+node('confirm'),2);
    await wait(()=>editor.executeJavaScript('!!document.querySelector(".inline-editor")'),'双击修改按钮');
    await editor.insertText('生成入场券');
    await switchMode('medium');
    const expected=structuredClone(original);
    const confirm=expected.pages[0].nodes.find(n=>n.id==='confirm');
    confirm.text='生成入场券';
    assert.deepEqual((await get()).project,{...expected,fidelity:'medium'});
    const group = '#inspector [data-style-group="fill"]';
    if (!await editor.executeJavaScript('document.querySelector('+JSON.stringify(group)+')?.open')) await click(editor,group+' summary');
    await click(editor,group+' [data-style-field="fill"]');
    await selectAllText(editor,key);
    await editor.insertText('#4057BA');
    await switchMode('low');
    confirm.style.fill='#4057BA';
    assert.deepEqual((await get()).project,{...expected,fidelity:'low'});
    nextSave = file('edited-low.yuanda');
    await click(editor,'#save-project');
    await wait(async()=>!(await get()).dirty,'保存低档手改');
    const stored=JSON.parse(await readFile(nextSave,'utf8'));
    assert.deepEqual(stored,{...expected,fidelity:'low'});
    await click(editor,'#new-project');
    assert.notEqual((await get()).project.id,original.id);
    nextOpen=nextSave;
    await click(editor,'#open-project');
    await wait(async()=> (await get()).filePath===nextOpen,'读回磁盘副本');
    assert.deepEqual((await get()).project,stored);
    assert.equal((await get()).dirty,false);
    await switchMode('medium');
    await switchMode('high');
    assert.deepEqual((await get()).project,expected);
    assert.equal((await visual(editor,'#nodes ')).fill,confirm.style.fill);
    nextSave=file('edited-high.yuanda');
    await click(editor,'#export-toggle');
    await click(editor,'#save-as');
    await wait(async()=> (await get()).filePath===nextSave,'另存高档工程');
    assert.deepEqual(JSON.parse(await readFile(nextSave,'utf8')),expected);
    await picture(editor,'restored-high');
    await writeFile(file('initial.json'),JSON.stringify(original,null,2));
    checks.push({name:'界面改字与填充，低档保存，新建后从磁盘重开，高档另存仅含预期两处修改',pages:expected.pages.length,nodes:expected.pages.reduce((n,p)=>n+p.nodes.length,0)});
    assert.deepEqual(errors,[]);
    await writeFile(file('result.json'),JSON.stringify({checks,errors},null,2));
    console.log('通过',checks);
  }
  void verify().then(()=>app.exit(0)).catch(async error=>{
    console.error(error,errors,checks);
    if(editor) await picture(editor,'failed');
    app.exit(1);
  });
}
