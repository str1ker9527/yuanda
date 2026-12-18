import {readHtmlForm} from '../core/html-import.mjs';

const E=window.YuandaEditor;
const dialog=document.createElement('dialog');
dialog.id='html-import';
dialog.setAttribute('aria-labelledby','html-import-title');
dialog.innerHTML=`
  <h2 id="html-import-title">从 HTML 导入表单</h2>
  <p>选择自己的本地静态表单。标签、输入框和按钮会成为可单独编辑的元件。</p>
  <div class="html-import-body">
    <div class="html-import-details">
      <label for="html-import-file">选择文件</label>
      <input type="file" id="html-import-file" accept=".html,.htm">
      <p>UTF-8 编码 · 最大 512 KiB · 一张表单</p>
      <strong id="html-import-status" role="status"></strong>
      <p>按单列排列。脚本、外部资源和提交行为不会导入，交互需在原搭内添加。</p>
      <ul id="html-import-notes"></ul>
    </div>
    <div id="html-import-preview" aria-label="新页面预览"></div>
  </div>
  <footer>
    <button id="html-import-cancel" class="secondary-button">取消</button>
    <button id="html-import-apply" class="primary-button" disabled>导入为新页面</button>
  </footer>`;
document.body.append(dialog);
const byId=id=>dialog.querySelector('#html-import-'+id);
const picker=byId('file'),status=byId('status'),apply=byId('apply'),preview=byId('preview'),notes=byId('notes');
let version=0,base,batch;
function checkBase(){
  const state=E.getState();
  if(!base||base.context.projectId!==state.project.id||base.revision!==state.revision){
    throw Error('工程已变化。请取消并重新导入，核对最新版本。');
  }
}
function reset(){
  version++;
  batch=null;
  preview.textContent='选择文件后预览布局';
  notes.replaceChildren();
  status.textContent='';
  apply.disabled=true;
  dialog.removeAttribute('aria-busy');
}
function showMapping({page,warnings}){
  status.textContent=page.name+' · '+page.nodes.length+' 个可编辑元件';
  for(const warning of warnings){
    const li=document.createElement('li');
    li.textContent=warning;
    notes.append(li);
  }
  const scale=Math.min(1,(preview.clientWidth-28)/page.width);
  const canvas=document.createElement('div');
  canvas.style.width=page.width*scale+'px';
  canvas.style.height=page.height*scale+'px';
  canvas.style.backgroundColor=page.background;
  for(const node of page.nodes){
    const item=document.createElement('span');
    item.className='html-import-'+node.type;
    item.textContent=node.value||node.text;
    const px=value=>value*scale+'px';
    Object.assign(item.style,{left:px(node.x),top:px(node.y),width:px(node.width),height:px(node.height),
      fontSize:px(node.style.fontSize),fontWeight:node.style.fontWeight});
    if(node.style.color)item.style.color=node.style.color;
    if(node.style.fill)item.style.backgroundColor=node.style.fill;
    if(node.style.stroke)item.style.borderColor=node.style.stroke;
    if(node.style.radius!==undefined)item.style.borderRadius=px(node.style.radius);
    canvas.append(item);
  }
  preview.replaceChildren(canvas);
}
picker.addEventListener('change',async()=>{
  reset();
  const file=picker.files[0],request=version;
  if(!file)return;
  dialog.setAttribute('aria-busy','true');
  try{
    const mapping=await readHtmlForm(file);
    if(request!==version)return;
    checkBase();
    const names=new Set(E.getState().project.pages.map(page=>page.name));
    const title=mapping.page.name;
    for(let i=2;names.has(mapping.page.name);i++)mapping.page.name=title+' ('+i+')';
    const commands=[{type:'addPage',page:mapping.page}];
    await window.yuanda.validateCommands({commands,expectedRevision:base.revision});
    if(request!==version)return;
    checkBase();
    showMapping(mapping);
    batch=commands;
    apply.disabled=false;
  }catch(error){
    if(request===version)status.textContent=error.message;
  }finally{
    if(request===version)dialog.removeAttribute('aria-busy');
  }
});
dialog.addEventListener('cancel',event=>{
  if(picker.disabled)event.preventDefault();
});
apply.onclick=async()=>{
  if(!batch||apply.disabled)return;
  apply.disabled=picker.disabled=byId('cancel').disabled=true;
  try{
    if(!await E.flushPendingEdits())throw Error('请先取消导入并处理未完成的编辑。');
    checkBase();
    const pageId=batch[0].page.id;
    if(!await E.command(batch,'导入 HTML 表单',base.context,{expectedRevision:base.revision})){
      throw Error('未能写入。请取消并重新核对工程。');
    }
    dialog.close();
    E.openPage(pageId);
    E.toast(E.shortcutLabel('已新增表单页面 · Ctrl + Z 可以撤销'));
  }catch(error){
    status.textContent=error.message;
  }finally{
    picker.disabled=byId('cancel').disabled=false;
  }
};
byId('cancel').onclick=()=>dialog.close();
dialog.addEventListener('close',()=>{reset();picker.value='';});
window.YuandaHtmlImport={
  async open(){
    if(dialog.open||!await E.flushPendingEdits())return;
    reset();
    base={context:E.captureContext(),revision:E.getState().revision};
    dialog.showModal();
  }
};
