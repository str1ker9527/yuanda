import { recognizeFields, formCommands } from '../core/screenshot-form.mjs';

async function open() {
  const E=window.YuandaEditor;
  if(!await E.flushPendingEdits()) return;
  const origin=E.captureContext(),revision=E.getState().revision;
  const dialog=document.createElement('dialog');
  dialog.id='shot-review';
  dialog.setAttribute('aria-label','从截图识别表单');
  dialog.innerHTML=`<h2>从截图识别表单</h2>
    <p>适合浅色背景、带边框的输入框和实色按钮。截图仅在本机处理，不会存入工程。</p>
    <div class="shot-body" hidden><div class="shot-original"><img alt="原始表单截图"><span></span></div>
    <div class="shot-fields"></div></div>
    <p role="status">选择一张 PNG，正在等待系统识别…</p>
    <footer><button id="shot-cancel">取消</button><button id="shot-add" disabled>添加为新页面</button></footer>`;
  const find=sel=>dialog.querySelector(sel), add=find('#shot-add'), status=find('[role=status]');
  document.body.append(dialog);
  dialog.onclose=()=>dialog.remove();
  dialog.onkeydown=event=>event.stopPropagation();
  find('#shot-cancel').onclick=()=>dialog.close();
  dialog.showModal();
  try {
    const image=await window.yuanda.readScreenshot();
    if(!dialog.open||!image){dialog.close();return;}
    const img=find('img');img.src=image.src; await img.decode();
    const canvas=document.createElement('canvas'),width=canvas.width=img.naturalWidth,height=canvas.height=img.naturalHeight;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);ctx.drawImage(img,0,0);
    const fields=recognizeFields({width,height,lines:image.lines,pixels:ctx.getImageData(0,0,width,height).data});
    if(!fields.length) throw Error('没有找到可编辑的文字或表单控件，请裁剪到单个表单再试。');
    find('.shot-body').hidden=false;
    const refresh=()=>{
      const count=fields.filter(n=>n.type!=='ignore').length;
      add.disabled=!count;add.textContent='添加为新页面（'+count+'）';
      status.textContent='请核对类型与文字。输入框中的文字仅作占位，未添加校验、提交或跳转规则。';
    };
    for(const [i,field] of fields.entries()) {
      const row=document.createElement('div');
      row.innerHTML=`<select aria-label="第 ${i+1} 项类型"><option value="text">文字</option><option value="input">输入框</option><option value="button">按钮</option><option value="ignore">跳过</option></select>
        <input aria-label="第 ${i+1} 项文字" maxlength="2000" placeholder="留空"><small></small>`;
      const input=row.querySelector('input'), select=row.querySelector('select'), meta=row.querySelector('small');
      input.value=field.text; select.value=field.type;
      const hint=()=>{meta.textContent=[field.x+'，'+field.y,field.reason].filter(Boolean).join('   ·   ');};
      hint();
      input.oninput=()=>{field.text=input.value;};
      select.onchange=()=>{
        field.type=select.value;input.disabled=field.type==='ignore';
        field.reason={input:'仅作占位提示',button:'未添加点击动作'}[field.type]||'';
        hint();refresh();
      };
      row.onmouseenter=()=>{
        const percent=n=>n*100+'%';
        Object.assign(find('.shot-original span').style,{display:'block',left:percent(field.x/width),top:percent(field.y/height),
          width:percent(field.width/width),height:percent(field.height/height)});
      };
      row.addEventListener('focusin',row.onmouseenter);
      find('.shot-fields').append(row);
    }
    refresh();
    add.onclick=async()=>{
      add.disabled=true;
      if(!await E.flushPendingEdits()){add.disabled=false;return;}
      if(!dialog.open) return;
      if(E.getState().revision!==revision||E.getState().project.id!==origin.projectId) {
        status.textContent='工程已变化，未添加页面。请取消后重新识别。';return;
      }
      const existing=E.getState().project.pages.map(page=>page.name);
      const commands=formCommands({width,height,fields,existing});
      const success=await E.command(commands,'从截图创建表单',origin,{expectedRevision:revision});
      if(success){dialog.close();E.openPage(commands[0].page.id);E.toast('已添加可编辑页面，可一次撤销。');}
      else status.textContent='未能添加页面，工程未改动。请取消后重新识别。';
    };
  } catch(error){status.textContent=error.message;}
}
window.YuandaScreenshot={open};
