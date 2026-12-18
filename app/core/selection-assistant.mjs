import { groupsForNode,isHierarchyLocked } from './hierarchy-model.mjs';

export function readTarget({project,selection,revision}) {
  const page=project.pages.find(p=>p.id===selection.pageId);
  const node=selection.nodeIds.length===1&&page?.nodes.find(n=>n.id===selection.nodeIds[0]);
  if(!node||!['text','button','rectangle'].includes(node.type)||!node.text.trim()||node.richText||
    groupsForNode(page,node.id).some(group=>group.componentId)||isHierarchyLocked(page,node.id))
    throw Error('请在普通页面上单选一个未锁定的纯文字、按钮或带文字的矩形。');
  if(Object.hasOwn(node.bindings??{},'text')) throw Error('此处文字由数据绑定控制，请先修改数据源或解除文字绑定。');
  if(node.text.length>2000) throw Error('选中文字超过 2000 字，请先缩短。');
  return {projectId:project.id,revision,pageId:page.id,nodeId:node.id,text:node.text};
}

export function checkTarget(state,target) {
  const message='工程或选区已变化，未写入。请重新选择后打开助手。';
  let current;
  try {current=readTarget(state);} catch {throw Error(message);}
  if(!target||Object.keys(current).some(k=>current[k]!==target[k])) throw Error(message);
  return current;
}

export function replacement(target,text) {
  if(typeof text!=='string'||!text.trim()||text.length>2000) throw Error('建议为空或超过 2000 字，请换个说法。');
  if(text===target.text) throw Error('建议与原文相同，可以换个说法。');
  return [{type:'updateNode',pageId:target.pageId,nodeId:target.nodeId,patch:{text}}];
}
