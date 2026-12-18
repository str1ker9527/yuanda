import { createBlankProject, DocumentEngine, makeNode } from './document.mjs';

// A pair of ordinary pages, using exactly the commands available to the editor.
export function createClickThrough() {
  const project = createBlankProject('我的第一个原型');
  const first = project.pages[0];
  Object.assign(first,{id:'intro',name:'预约活动',background:'#F2F5F8',width:760,height:480});
  const engine = new DocumentEngine(project);
  const commands = [{type:'addPage',page:{id:'success',name:'预约成功',width:760,height:480,background:'#F2F5F8'}}];
  for (const [pageId,heading,caption,button,action,target] of [
    ['intro','周末读书会','周六  14:00    ·    城市图书馆  2 楼','预约参加','starter-next','success'],
    ['success','预约成功','活动开始前 15 分钟可以签到。','返回活动页','starter-back','intro']
  ]) {
    const add = (type,id,name,x,y,width,height,style,other={}) => commands.push({type:'addNode',pageId,
      node:makeNode(type,{id,name,x,y,width,height,style:{stroke:'transparent',strokeWidth:0,align:'center',...style},...other})});
    add('rectangle',pageId+'-card','活动卡片',92,42,576,396,{fill:'#FFFFFF',radius:22});
    add('text',pageId+'-series','栏目名',156,93,448,32,{color:'#087462',fontSize:16,fontWeight:600},{text:'城市活动    /    阅读'});
    add('text',pageId+'-title','活动标题',126,137,508,68,{color:'#142C40',fontSize:38,fontWeight:600},{text:heading});
    add('text',pageId+'-sub','活动说明',120,215,520,42,{color:'#526879',fontSize:18},{text:caption});
    add('button',action,button,228,305,304,60,{fill:'#087462',color:'#FFFFFF',fontWeight:600,fontSize:18,radius:10},{
      text:button,interactions:[{event:'click',actions:[{type:'navigate',pageId:target}]}]
    });
  }
  engine.apply(commands,{label:'创建活动预约示例'});
  return engine.getSnapshot();
}
