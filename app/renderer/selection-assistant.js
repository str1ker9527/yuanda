import { readTarget,checkTarget,replacement } from '../core/selection-assistant.mjs';

async function open() {
  const E=window.YuandaEditor;
  if(!await E.flushPendingEdits()) return;
  const snapshot=()=>({...E.getState(),selection:E.getSelection()});
  const context=E.captureContext();
  if(context.targetKind!=='page'||context.viewId||E.getViewModel().getCanvasViews(E.getState().project,E.getRawPage()).length) {
    E.toast('目前支持普通页面，请先退出母版或换到没有自适应视图的页面。','warning');return;
  }
  let target;
  try {target=readTarget(snapshot());}catch(e){E.toast(e.message,'warning');return;}
  function guard() {
    if(!dialog.open||JSON.stringify(context)!==JSON.stringify(E.captureContext()))
      throw Error('选区已变化，未写入。请重新打开助手。');
    checkTarget(snapshot(),target);
  }
  const dialog=document.createElement('dialog');
  dialog.id='selection-assistant';
  dialog.setAttribute('aria-labelledby','rewrite-heading');
  dialog.innerHTML=`<h2 id="rewrite-heading">改写选中文字</h2>
    <p class="rewrite-target"></p><div class="rewrite-source"></div>
    <label>希望怎么改？<textarea autofocus rows="3" maxlength="500" placeholder="例如，缩短成四个字，突出报名这个动作"></textarea></label>
    <section hidden><strong>改写建议</strong><div class="rewrite-result"></div></section>
    <p class="rewrite-privacy">点击发送后，原搭会通过本机已登录的 Codex 联网处理上方原文和你的要求，可能消耗额度。请勿发送敏感内容。</p>
    <p role="status"></p>
    <footer><button id="rewrite-close">关闭</button>
    <button id="rewrite-send" disabled>发送给 Codex</button><button id="rewrite-apply" hidden>只改这一处</button></footer>`;
  const $=s=>dialog.querySelector(s);
  const input=$('textarea'),send=$('#rewrite-send'),apply=$('#rewrite-apply'),note=$('[role=status]');
  $('.rewrite-target').textContent=E.getPage().name+'  /  '+E.getNodes()[0].name+'  ·  原文';
  $('.rewrite-source').textContent=target.text;
  let requestId,changes;
  function reset() {
    changes=null;apply.hidden=true;$('section').hidden=true;note.textContent='';
    send.disabled=!input.value.trim();send.textContent='发送给 Codex';
  }
  input.oninput=reset;
  send.onclick=async()=>{
    if(requestId||send.disabled) return;
    reset();send.disabled=true;input.disabled=true;
    try {
      if(!await E.flushPendingEdits()) return;
      guard();requestId=crypto.randomUUID();note.textContent='正在请求建议，可随时关闭。';
      const text=await window.yuanda.suggestText({requestId,target,instruction:input.value});
      guard();
      const commands=replacement(target,text);
      const checked=await E.validate(commands,context,target.revision);
      guard();
      if(!checked.valid) throw Error('未通过工程检查，未写入。');
      changes=commands;
      $('.rewrite-result').textContent=text;$('section').hidden=false;
      send.textContent='重新生成';apply.hidden=false;note.textContent='尚未修改。应用后可一次撤销。';
    } catch(e) {note.textContent=e.message;}
    finally {requestId=null;input.disabled=false;send.disabled=!input.value.trim();}
  };
  apply.onclick=async()=>{
    if(!changes||apply.disabled) return;
    apply.disabled=send.disabled=input.disabled=true;
    try {
      if(!await E.flushPendingEdits()) return;
      guard();
      if(!await E.command(changes,'助手改写选中文字',context,{expectedRevision:target.revision,selectionTarget:target}))
        throw Error('工程或选区已变化，建议未应用。');
      dialog.close();E.toast('已改写选中文字，可一次撤销。');
    } catch(e) {reset();note.textContent=e.message;}
    finally {apply.disabled=send.disabled=input.disabled=false;}
  };
  $('#rewrite-close').onclick=()=>dialog.close();
  dialog.onkeydown=e=>e.stopPropagation();
  dialog.onclose=()=>{
    if(requestId) window.yuanda.cancelSuggestion(requestId).catch(()=>{});
    dialog.remove();
  };
  document.body.append(dialog);dialog.showModal();
}
window.YuandaAssistant={open};
