// Original, two-page demo. All artwork consists of editable Yuanda nodes.
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBlankProject, DocumentEngine, makeNode } from '../app/core/document.mjs';
import { exportHtml } from '../app/core/html-export.mjs';

const project = createBlankProject('周末放映室');
project.id = 'weekend-cinema';
project.variables = [{ name:'seat', type:'string', value:'' }];
const [map, ticket] = project.pages = [['screen','选择座位'], ['ticket','入场券']].map(([id,name]) =>
  ({ id, name, width:1120, height:736, background:'#F6F6F0', nodes:[] }));
const navy = '#142C40', quiet = '#526879', white = '#FFFFFF', green = '#087462', mint = '#BAF5CB';
const seat = {op:'var',name:'seat'};
const hasSeat = {op:'neq',args:[seat,'']};
const empty = {op:'eq',args:[seat,'']};
const choose = value => ({type:'setVariable',name:'seat',value});
const click = (...actions) => ({event:'click',actions});
const go = page => ({type:'navigate', pageId:page.id});
const pad = {top:0,left:0,right:0,bottom:0};
function add(page, type, id, name, x,y,width,height, style, props={}) {
  const node = makeNode(type, {id,name,x,y,width,height,style:{
    stroke:'transparent', strokeWidth:0, radius:0, color:navy, padding:pad,
    verticalAlign:'middle', ...style
  },...props});
  page.nodes.push(node);
  return node;
}
const box = (p,id,name,x,y,w,h,fill,radius=0) => add(p,'rectangle',id,name,x,y,w,h,{fill,radius});
const label = (p,id,text,x,y,w,h,fontSize,color=navy,fontWeight=500,align='left',props={}) =>
  add(p,'text',id,text,x,y,w,h,{fontSize,color,fontWeight,align},{text,...props});
const button = (p,id,text,x,y,width,interactions) =>
  add(p,'button',id,text,x,y,width,56,{fill:green,radius:12,color:white,fontSize:18,fontWeight:600},
    {text,interactions,stateStyles:{hover:{fill:'#07584C'},pressed:{fill:navy}}});

function poster(p) {
  const id = key => p.id+'-art-'+key;
  const x = 48, y = 116, w = 336;
  const sky = box(p,id('sky'),'暮色天空',x,y,w,420,'#FFC78A');
  sky.style.fillPaint = {type:'linear',angle:180,stops:[
    {offset:0,color:'#F26A52',opacity:1},{offset:1,color:'#FFDF98',opacity:1}
  ]};
  sky.styleOverrideKeys.push('fillPaint');
  label(p,id('top'),'W E E K E N D     /     N °   0 7',x+24,y+22,290,26,12,navy,700);
  label(p,id('title'),'潮汐来信',x+22,y+50,300,64,46,navy,700);
  label(p,id('en'),'Letters from the Tide',x+25,y+117,290,26,17,navy);
  add(p,'ellipse',id('sun'),'落日',x+165,y+155,122,122,{fill:'#FFF0AF'});
  const land = (key,name,fill,points) => add(p,'path',id(key),name,x,y+150,w,270,{fill},{
    path:{closed:true,points:points.map(([a,b])=>({x:a/336,y:b/270,inX:null,inY:null,outX:null,outY:null}))}
  });
  land('capes','远处山岬','#C54E3A',[[0,92],[66,66],[92,81],[147,70],[210,111],[290,80],[336,65],[336,138],[0,138]]);
  box(p,id('water'),'海面',x,y+264,w,156,'#267B81');
  for (const [i,len] of [76,51,39,65,25,43,22,10].entries()) {
    box(p,id('gleam-'+i),'水面倒影',x+226-len/2+(i%2?4:-4),y+268+i*7,len,3,'#FFE39C');
  }
  land('shore','海岸线','#175362',[[0,59],[54,85],[113,92],[160,121],[186,129],[62,137],[136,158],[0,171]]);
  land('cliff','近岸礁石',navy,[[0,149],[67,165],[151,194],[227,175],[291,137],[336,117],[336,270],[0,270]]);
  box(p,id('tower'),'灯塔',x+69,y+192,13,48,'#FFEFBA');
  box(p,id('light'),'灯室',x+66,y+184,19,9,navy);
  box(p,id('window'),'灯光',x+72,y+185,7,6,'#FFE390');
  box(p,id('roof'),'塔尖',x+74,y+174,3,12,navy);
  label(p,id('foot'),'第七场     /     海岸短片展映',x+25,y+365,300,30,16,'#FFEDCA',600);
}

for (const p of [map,ticket]) {
  const id = key => p.id+'-'+key;
  box(p,id('header'),'页头',0,0,1120,78,navy);
  for (let i=0;i<3;i++) add(p,'rectangle',id('brand-'+i),'放映室标志',51+i*10,26,6,26,{radius:2,fill:mint},{rotation:17});
  label(p,id('brand'),'周末放映室',92,16,260,46,23,white,600);
  label(p,id('issue'),'WEEKEND CINEMA    /    VOL. 07',684,22,386,34,14,mint,600,'right');
  poster(p);
  label(p,id('time'),'周六    19:30  –  21:00',48,551,342,44,23,navy,600);
  label(p,id('venue'),'海风影院    /    2 号厅    ·    90 分钟',48,600,341,30,16,quiet);
  label(p,id('note'),'虚构场次，体验过程不会产生订单。',48,666,340,28,14,quiet);
  box(p,id('card'),'票面',420,116,652,578,white,20);
}
label(map,'heading','选择座位',460,145,222,48,28,navy,700);
for (const [i,[text,fill]] of [['可选','#E2EBEF'],['已售','#82939D'],['已选',green]].entries()) {
  box(map,'key-'+i,text,799+i*81,164,15,15,fill,4);
  label(map,'legend-'+i,text,821+i*81,155,52,32,14,quiet);
}
box(map,'screen-line','银幕',558,218,382,5,'#BCD7D3',3);
label(map,'screen-text','银   幕',552,228,394,28,13,quiet,500,'center');
const sold = new Set('A3 A4 B1 B5 B6 C3 C4 C6 D2 D3 E6 F7'.split(' '));
for (const [row,letter] of Array.from('ABCDEF').entries()) {
  const y = 275+row*45;
  label(map,'row-'+letter,letter,464,y,30,34,14,quiet,600,'center');
  for (let i=0;i<8;i++) {
    const code = letter+(i+1), x = 523+54*i+(i>=4?36:0), disabled = sold.has(code);
    const style = {fill:'#E2EBEF',color:navy,fontSize:14,fontWeight:600,radius:8};
    add(map,'button','seat-'+code,'座位 '+code,x,y,43,34,disabled?{...style,fill:'#82939D'}:style,{
      text:disabled?'':String(i+1), disabled,
      stateStyles: disabled ? {disabled:{fill:'#82939D'}} : {hover:{fill:mint}},
      interactions: disabled ? [] : [click(choose(code))]
    });
    if (!disabled) add(map,'button','mark-'+code,'取消 '+code,x,y,43,34,{...style,fill:green,color:white},{
      text:code, visible:false, bindings:{visible:{op:'eq',args:[seat,code]}}, interactions:[click(choose(''))]
    });
  }
}
box(map,'rule','分隔线',460,568,572,1,'#E2EBEF');
label(map,'empty','请选择一个座位',460,604,323,50,19,quiet,500,'left',{bindings:{visible:empty}});
label(map,'selection','已选座位',460,604,323,50,22,navy,600,'left',
  {visible:false,bindings:{visible:hasSeat,text:{op:'concat',args:['座位  ',seat,'    /    1 人']}}});
button(map,'confirm','确认座位   →',835,601,197,[
  {...click(go(ticket)),condition:hasSeat},
  {...click({type:'setText',targetId:'empty',value:'请先点击一个浅色座位'}),caseMode:'else'}
]);
label(ticket,'result','入场券',466,164,360,50,30,navy,700);
label(ticket,'ticket-label','WEEKEND CINEMA    /    ADMIT ONE',467,224,520,32,15,green,600);
box(ticket,'ticket-band','座位信息',466,283,560,142,navy,12);
label(ticket,'ticket-film','潮汐来信',492,300,288,57,31,white,600);
label(ticket,'ticket-screen','2 号厅    /    周六 19:30',492,362,300,32,17,mint,600);
label(ticket,'ticket-seat','座号',816,300,174,100,65,mint,700,'right',{bindings:{text:seat}});
label(ticket,'no-ticket','尚未选座',790,322,204,66,25,mint,600,'right',{bindings:{visible:empty}});
label(ticket,'ticket-info','本页仅用于原型演示，无法凭此入场。',467,466,554,36,17,quiet);
button(ticket,'return','返回选座',466,592,560,[click(choose(''),go(map))]);

const snapshot = new DocumentEngine(project).getSnapshot();
assert.deepEqual(new DocumentEngine(snapshot).getSnapshot(),snapshot);
const root = fileURLToPath(new URL('../',import.meta.url));
const outputs = [['samples/yuanda/周末放映室.yuanda',JSON.stringify(snapshot,null,2)+'\n'],['exports/周末放映室.html',exportHtml(snapshot)]];
for (const [name,content] of outputs) {
  const file = path.join(root,name);
  const old = await readFile(file,'utf8').catch(error => { if(error.code!=='ENOENT') throw error; });
  if (old === content) continue;
  if (old !== undefined) {
    const history = path.join(root,'.local/cinema/previous');
    await mkdir(history,{recursive:true});
    const backup = await mkdtemp(path.join(history,'run-'));
    await writeFile(path.join(backup,path.basename(file)),old,{flag:'wx'});
  }
  await mkdir(path.dirname(file),{recursive:true});
  await writeFile(file,content);
}
