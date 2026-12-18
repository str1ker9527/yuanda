import { electronExecutable } from './platform-runtime.mjs';
/** Trusted desktop input against the real renderer and command engine; file-dialog IPC is spied. */
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),output=path.join(root,'.local/editor-shell-ui');await mkdir(output,{recursive:true});
if(!process.versions.electron){
  const {spawn}=await import('node:child_process'),directory=await mkdtemp(path.join(output,'run-')),env={...process.env,TEMP:directory,TMP: directory, TMPDIR: directory};delete env.ELECTRON_RUN_AS_NODE;
  const code=await new Promise(resolve=>{const child=spawn(electronExecutable(root),[fileURLToPath(import.meta.url),'--output',directory],{cwd:root,windowsHide:true,stdio:'inherit',env}),timer=setTimeout(()=>child.kill(),90000);child.once('error',()=>{clearTimeout(timer);resolve(1);});child.once('exit',code=>{clearTimeout(timer);resolve(code??1);});});
  let result;try{result=JSON.parse(await readFile(path.join(directory,'result.json'),'utf8'));}catch(error){result={ok:false,error:error.message};}Object.assign(result,{directory,exitCode:code});result.ok&&=code===0;await writeFile(path.join(output,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));process.exitCode=result.ok?0:1;
}else void(async()=>{
  const {app,BrowserWindow,ipcMain}=await import('electron'),directory=process.argv[process.argv.indexOf('--output')+1],checks=[],errors=[],calls=[];let win;
  app.commandLine.appendSwitch('force-device-scale-factor','1');app.setPath('userData',path.join(directory,'profile'));app.setPath('sessionData',path.join(directory,'session'));app.setPath('logs',path.join(directory,'logs'));
  try{
    const {DocumentEngine,createBlankProject,makeNode}=await import('../app/core/document.mjs'),p=createBlankProject('桌面工作区 · 菜单与右键');p.pages[0].id='shell-page';p.pages[0].width=900;p.pages[0].height=650;
    p.pages[0].nodes=[makeNode('rectangle',{id:'first',x:280,y:80,width:170,height:90,text:'先选此卡片'}),makeNode('button',{id:'second',x:80,y:250,width:150,height:60,text:'再选此按钮'}),makeNode('rectangle',{id:'third',x:600,y:90,width:160,height:100,text:'第三个元件'})];
    const engine=new DocumentEngine(p);let selection={pageId:'shell-page',nodeIds:[]},token='';
    const agent={enabled:false,requests:0,mcp:{command:"Demo's 原搭",args:['prototype "test".mjs','--connection','demo\\connection.json'],env:{ELECTRON_RUN_AS_NODE:'1'}}};
    const getState=()=>({project:engine.getSnapshot(),revision:engine.revision,canUndo:engine.canUndo,canRedo:engine.canRedo,dirty:true,selection,agent,appVersion:'0.2-preview.8-test'}),emit=()=>{const s=getState();win.webContents.send('yuanda:state',s);return s;};
    const api={getState,getAgentInfo:()=>agent,setSelection:s=>selection=s,command:b=>{engine.apply(b.commands,{expectedRevision:b.expectedRevision,label:b.label});return emit();},undo:()=>{engine.undo();return emit();},redo:()=>{engine.redo();return emit();},libraryList:()=>({libraries:[],errors:[]}),markInternalClipboard:()=>({token:token='shell-internal'}),readPasteSource:()=>({kind:'internal',token})};
    api.validateCommands=({commands,expectedRevision})=>{
      assert.equal(expectedRevision,engine.revision);
      new DocumentEngine(engine.getSnapshot()).apply(commands);
      return {valid:true,revision:engine.revision,count:commands.length};
    };
    for(const name of ['newProject','openProject','saveProject','saveProjectAs','exportRp','exportHtml','preview'])api[name]=()=>{calls.push(name);return null;};
    for(const[name,fn]of Object.entries(api))ipcMain.handle('yuanda:'+name,async(_, ...args)=>{try{return{ok:true,value:await fn(...args)};}catch(error){return{ok:false,error:{message:error.message,code:error.code}};}});
    await app.whenReady();win=new BrowserWindow({width:1480,height:960,show:false,webPreferences:{preload:path.join(root,'app/preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false,offscreen:true,backgroundThrottling:false}});win.removeMenu();win.webContents.on('console-message',(_,level,message)=>{if(level>=3)errors.push(message);});
    const js=s=>win.webContents.executeJavaScript(s),delay=ms=>new Promise(r=>setTimeout(r,ms)),wait=async(fn,label)=>{for(let i=0;i<120;i++){if(await fn())return;await delay(25);}throw new Error('Timed out: '+label);};
    const captureAttempts=[];
    const capture=async name=>{for(let attempt=1;attempt<=3;attempt++){await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');try{const picture=await win.webContents.capturePage();assert(!picture.isEmpty(),'Screenshot must contain pixels');await writeFile(path.join(directory,name),picture.toPNG());captureAttempts.push({name,attempt,ok:true});return;}catch(error){captureAttempts.push({name,attempt,ok:false,error:error.message});if(!String(error.message).includes('UnknownVizError')||attempt===3)throw error;await delay(100*attempt);}}};
    const rect=s=>js(`(()=>{const r=document.querySelector(${JSON.stringify(s)}).getBoundingClientRect();return{x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),left:r.left,top:r.top,right:r.right,bottom:r.bottom}})()`);
    const click=async(s,button='left',modifiers=[])=>{const r=await rect(s);assert(await js(`document.querySelector(${JSON.stringify(s)}).contains(document.elementFromPoint(${r.x},${r.y}))`),'Uncovered target '+s);for(const type of ['mouseMove','mouseDown','mouseUp'])win.webContents.sendInputEvent({type,x:r.x,y:r.y,button,clickCount:1,modifiers});await delay(90);};
    const key=async(keyCode,modifiers=[])=>{for(const type of ['keyDown','keyUp'])win.webContents.sendInputEvent({type,keyCode,modifiers});await delay(75);};
    const action=id=>click(`[data-menu-action="${id}"]`),top=id=>click(`[data-desktop-menu="${id}"]`),check=async(name,fn)=>{await fn();checks.push(name);};
    await win.loadFile(path.join(root,'app/renderer/index.html'));win.webContents.focus();await wait(()=>js('!!window.YuandaShell&&!!YuandaEditor.getState()'),'shell ready');await delay(250);
    await js("YuandaEditor.setZoom(.85);window.__trusted=[];for(const type of ['pointerdown','keydown','contextmenu'])document.addEventListener(type,e=>__trusted.push(e.isTrusted),true);void 0");
    // Test clipboard payloads without reading or changing the system clipboard.
    await js("window.__copies=[];Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>__copies.push(value)}});void 0");
    const agentButtons=['#copy-agent-toml','#copy-agent-json','#copy-agent-prompt'];
    await check('agent-offline-manual-and-sensitive-paste',async()=>{
      await click('#agent-toggle');
      assert.match(await js("document.querySelector('#agent-status').innerText"),/手动/);
      for(const selector of agentButtons)assert(await js("document.querySelector('"+selector+"').disabled"));
      const revision=engine.revision;
      await click('#agent-example-card');
      await wait(()=>js("!document.querySelector('#agent-apply').disabled"),'manual preview without MCP');
      assert.equal(engine.revision,revision);
      const draft=await js("document.querySelector('#agent-commands').value");
      const fake='b'.repeat(64);
      for(const value of [fake,'Bearer '+fake,JSON.stringify({version:1,token:fake,pid:123})]){
        const blocked=await js(`(()=>{const data=new DataTransfer();data.setData('text/plain',${JSON.stringify(value)});return !document.querySelector('#agent-commands').dispatchEvent(new ClipboardEvent('paste',{cancelable:true,clipboardData:data}));})()`);
        assert(blocked,'synthetic paste must be cancelled before insertion');
      }
      assert.equal(await js("document.querySelector('#agent-commands').value"),draft);
      assert(await js("document.querySelector('#agent-apply').disabled"));
      assert.equal(await js('__copies.length'),0);
      await js("const draftInput=document.querySelector('#agent-commands');draftInput.value='';draftInput.dispatchEvent(new Event('input'));void 0");
      await click('#agent-close');
    });
    await check('agent-config-separate-from-first-read-only-request',async()=>{
      agent.enabled=true;agent.requests=2;emit();
      await click('#agent-toggle');
      const info=await js("document.querySelector('#agent-panel').innerText");
      assert.match(info,/本机入口已就绪/);assert.match(info,/核对连接/);assert.doesNotMatch(info,/已连接/);
      for(const phrase of ['.codex/config.toml','完整工程','令牌','手动指令'])assert(info.includes(phrase),phrase);
      const before=engine.revision;
      for(const selector of agentButtons)await click(selector);
      const [toml,json,prompt]=await js('__copies');
      assert.deepEqual(JSON.parse(json),{mcpServers:{yuanda:agent.mcp}});
      assert.match(toml,/^\[mcp_servers\.yuanda\]/);
      assert.equal(JSON.parse(toml.match(/^command = (.+)$/m)[1]),agent.mcp.command);
      assert.deepEqual(JSON.parse(toml.match(/^args = (.+)$/m)[1]),agent.mcp.args);
      assert.match(toml,/\[mcp_servers\.yuanda\.env\]\nELECTRON_RUN_AS_NODE = "1"/);
      assert.match(prompt,/只读/);assert.match(prompt,/选区/);assert.match(prompt,/不.*修改/);
      assert.doesNotMatch(prompt,/connection\.json|Demo|mcp_servers|mcpServers|yuanda_apply/);
      assert.equal(engine.revision,before);
      await click('#agent-close');
    });
    await check('agent-small-window-both-themes',async()=>{
      win.setSize(1100,720);await delay(180);await click('#agent-toggle');
      await wait(()=>js("!document.querySelector('#agent-panel .copied')"),'copy feedback cleared');
      const nodePaint=()=>js("Array.from(document.querySelectorAll('.design-node'),n=>[getComputedStyle(n).color,getComputedStyle(n).backgroundColor])");
      const original=await nodePaint();
      for(const theme of ['light','dark']){
        await js("document.documentElement.dataset.editorTheme='"+theme+"'");await delay(200);
        assert(await js("document.querySelector('#agent-panel').scrollWidth<=document.querySelector('#agent-panel').clientWidth"));
        for(const target of [...agentButtons,'#agent-example-card','#agent-review','#agent-apply','#agent-close']){
          const r=await rect(target);
          assert(await js(`document.querySelector('${target}').contains(document.elementFromPoint(${r.x},${r.y}))`),'agent control must be visible '+target);
        }
        await capture('agent-'+theme+'.png');
        assert.deepEqual(await nodePaint(),original,'switching shell theme must preserve node paint');
        const lowContrast=await js(`(()=>{
          const intensity=value=>{const n=value/255;return n<=0.04045?n/12.92:((n+0.055)/1.055)**2.4};
          const luminance=rgb=>{const [r,g,b]=rgb.match(/[0-9]+/g).map(intensity);return .2126*r+.7152*g+.0722*b};
          return ['.topbar','.desktop-menubar','.toolbar','.dock-rail','.dock-zone .panel-header','#agent-panel'].filter(selector=>{
            const style=getComputedStyle(document.querySelector(selector));
            const text=luminance(style.color),surface=luminance(style.backgroundColor);
            return (Math.max(text,surface)+.05)/(Math.min(text,surface)+.05)<4.5;
          });
        })()`);
        assert.deepEqual(lowContrast,[],theme+' shell needs legible labels');
      }
      await click('#agent-close');win.setSize(1480,960);await js("document.documentElement.dataset.editorTheme='light'");await delay(150);
    });
    await check('platform-shortcuts-match-menu-toolbar-and-help',async()=>{
      const mac=process.platform==='darwin', save=mac?'⌘S':'Ctrl+S',saveAs=mac?'⇧⌘S':'Ctrl+Shift+S';
      assert.equal(await js("document.querySelector('#save-project').title"),"保存 "+save);
      assert.equal(await js("document.querySelector('#save-project').getAttribute('aria-label')"),"保存 "+save);
      assert.equal(await js("document.querySelector('#redo').title"),mac?'重做 ⇧⌘Z':'重做 Ctrl+Shift+Z');
      await top('file');
      assert.equal(await js("document.querySelector('[data-menu-action=save-as] .desktop-menu-key').textContent"),saveAs);
      await key('Escape');
      await click('#help-button');
      assert(await js("document.body.innerText.includes("+JSON.stringify(mac?'⌘S 保存':'Ctrl + S 保存')+")"));
      await key('Escape');
    });
    await check('quick-file-tools-upper-left-and-real-IPC',async()=>{const save=await rect('#save-project'),name=await rect('#project-name'),menu=await rect('#desktop-menubar'),toolbar=await rect('.toolbar');assert(save.right<name.left);assert(menu.bottom<=toolbar.top+1);for(const id of ['new-project','open-project','save-project'])await click('#'+id);assert.deepEqual(calls.splice(0),['newProject','openProject','saveProject']);});
    await check('file-menu-save-as-export-and-keyboard-access',async()=>{await key('f',['alt']);assert(await js('!!document.querySelector("[data-menu-action=save-as]")'));await action('save-as');assert.equal(calls.pop(),'saveProjectAs');await top('publish');await action('export-rp');assert.equal(calls.pop(),'exportRp');await key('F5');assert.equal(calls.pop(),'preview');await key('n',['control']);assert.equal(calls.pop(),'newProject');await top('file');await key('Escape');assert.equal(await js('document.querySelectorAll(".desktop-menu").length'),0);});
    await check('right-click-unselected-widget-selects-and-duplicate-is-one-undo',async()=>{await click('.design-node[data-node-id="second"]','right');assert.deepEqual(await js('YuandaEditor.getSelection().nodeIds'),['second']);await capture('widget-context.png');const before=engine.revision;await action('duplicate');await wait(()=>engine.getSnapshot().pages[0].nodes.length===4,'duplicate');assert.equal(engine.revision,before+1);await click('#undo');assert.equal(engine.getSnapshot().pages[0].nodes.length,3);});
    await check('right-click-preserves-multi-select-and-first-selected-alignment',async()=>{await click('.design-node[data-node-id="first"]');await click('.design-node[data-node-id="second"]','left',['shift']);await click('.design-node[data-node-id="second"]','right');assert.deepEqual(await js('YuandaEditor.getSelection().nodeIds'),['first','second']);await action('align');await action('align-left');await wait(()=>engine.getSnapshot().pages[0].nodes[1].x===280,'first selection anchor');assert.equal(engine.getSnapshot().pages[0].nodes[0].x,280);await click('#undo');});
    await check('group-lock-unlock-from-context-and-undo',async()=>{await top('arrange');await action('group');await wait(()=>engine.getSnapshot().pages[0].groups.length===1,'group created');await click('.design-node[data-node-id="first"]','right');await action('lock');await wait(()=>engine.getSnapshot().pages[0].groups[0].locked,'locked');await click('.design-node[data-node-id="first"]','right');assert(await js('document.querySelector("[data-menu-action=delete]").disabled'));await action('unlock');await wait(()=>!engine.getSnapshot().pages[0].groups[0].locked,'unlocked');await top('arrange');await action('ungroup');await wait(()=>engine.getSnapshot().pages[0].groups.length===0,'ungrouped');});
    await check('layer-one-step-preserves-block-order',async()=>{await js("YuandaEditor.select(['first','second']);void 0");await top('arrange');await action('forward');assert.deepEqual(engine.getSnapshot().pages[0].nodes.map(n=>n.id),['third','first','second']);await click('#undo');});
    await check('cut-paste-roundtrip-and-undo',async()=>{await js("YuandaEditor.select([]);void 0");await click('.design-node[data-node-id="second"]');await key('x',['control']);await wait(()=>engine.getSnapshot().pages[0].nodes.length===2,'cut');await top('edit');await action('paste');await wait(()=>engine.getSnapshot().pages[0].nodes.length===3,'paste');assert.equal(engine.getSnapshot().pages[0].nodes.at(-1).text,'再选此按钮');await click('#undo');await click('#undo');assert(engine.getSnapshot().pages[0].nodes.some(n=>n.id==='second'));});
    await check('view-grid-menu-checkmarks-and-independent-snap',async()=>{await top('view');await action('grid');await action('toggle-grid');assert.equal(await js('YuandaWorkspace.preferences().grid'),true);const before=await js('YuandaWorkspace.preferences().snapGrid');await top('view');await action('grid');assert.equal(await js('document.querySelector("[data-menu-action=toggle-grid]").getAttribute("aria-checked")'),'true');await action('toggle-grid');assert.equal(await js('YuandaWorkspace.preferences().snapGrid'),before);});
    await check('menus-dismiss-on-engine-change-and-do-not-nudge',async()=>{await click('.design-node[data-node-id="first"]');const before=engine.getSnapshot().pages[0].nodes[0].x;await top('edit');await key('Down');await key('Right');assert.equal(engine.getSnapshot().pages[0].nodes[0].x,before);engine.apply([{type:'renameProject',name:'远程修改后菜单关闭'}]);emit();await wait(()=>js('document.querySelectorAll(".desktop-menu").length===0'),'stale menu dismissed');});
    await check('toolbar-context-opens-workspace-preferences',async()=>{await click('.toolbar','right');await action('toolbar-settings');assert(await js('document.querySelector("#navigation-settings").open'));await key('Escape');});
    await check('small-window-menu-clamps-and-content-fits',async()=>{win.setSize(1100,720);await delay(100);await top('view');const r=await rect('.desktop-menu');assert(r.left>=0&&r.right<=1100&&r.top>=0&&r.bottom<=720);await key('Escape');assert(await js('document.documentElement.scrollWidth<=innerWidth'));win.setSize(1480,960);await delay(100);});
    await js("YuandaWorkspace.setPreferences({grid:true,gridSize:10});void 0");await top('file');await capture('file-menu.png');await key('Escape');await capture('workspace.png');
    assert((await js('__trusted')).every(Boolean));assert.deepEqual(errors,[]);await writeFile(path.join(directory,'result.json'),JSON.stringify({ok:true,checks,errors,captureAttempts,fileDialogs:'IPC route verified; filesystem behavior covered separately by desktop integration',trustedInput:true},null,2));win.destroy();app.exit(0);
  }catch(error){let screenshotError=null;if(win&&!win.isDestroyed())try{await writeFile(path.join(directory,'failure.png'),(await win.webContents.capturePage()).toPNG());}catch(captureError){screenshotError=captureError.message;}await writeFile(path.join(directory,'result.json'),JSON.stringify({ok:false,checks,errors,fatal:error.stack,screenshotError},null,2));app.exit(1);}
})();
