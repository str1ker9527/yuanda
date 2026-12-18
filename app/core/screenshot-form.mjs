import { makeNode } from './document.mjs';

// This intentionally handles simple light forms, not arbitrary page segmentation.
// Detect closed outlines too, including empty inputs that OCR cannot see.
function controls(width,height,rgba) {
  const count=width*height, ink=new Uint8Array(count), queue=new Uint32Array(count), boxes=[];
  for(let i=0;i<count;i++) {
    const k=i*4;
    if((255-Math.min(rgba[k],rgba[k+1],rgba[k+2]))*rgba[k+3] > 22*255) ink[i]=1;
  }
  for(let i=0;i<count;i++) {
    if(ink[i]!==1) continue;
    let read=0,size=0,x=width,y=height,right=0,bottom=0;
    const visit=k=>{if(ink[k]===1){ ink[k]=2;queue[size++]=k; }};
    visit(i);
    while(read<size) {
      const k=queue[read++],col=k%width,row=Math.floor(k/width);
      x=Math.min(x,col); right=Math.max(right,col); y=Math.min(y,row); bottom=Math.max(bottom,row);
      if(col>0) visit(k-1);
      if(col<width-1) visit(k+1);
      if(row>0) visit(k-width);
      if(row<height-1) visit(k+width);
    }
    const w=right-x+1,h=bottom-y+1;
    if(w<52||h<19||h>height*.6||w<h*1.25) continue;
    let edges=0;
    for(let j=x;j<=right;j++) if(ink[y*width+j] && ink[bottom*width+j]) edges++;
    if(edges<w*.7) continue;
    let sides=0;
    for(let j=y;j<=bottom;j++) if(ink[j*width+x] && ink[j*width+right]) sides++;
    if(sides<h*.43) continue;
    const k=4*(y*width+Math.floor((x+right)/2));
    const color='#'+Array.from(rgba.slice(k,k+3),n=>n.toString(16).padStart(2,'0')).join('');
    boxes.push({x,y,width:w,height:h,color,type:size>w*h*.55?'button':'input',parts:[]});
    if(boxes.length>80) throw Error('控件过多，请裁剪到单个表单。');
  }
  // An outer card can share the same stroke as its child fields. Attach a
  // caption to the smallest remaining control instead of swallowing the form.
  return boxes.filter(b=>!boxes.some(inner=>inner.x>b.x&&inner.y>b.y&&
    inner.x+inner.width<b.x+b.width&&inner.y+inner.height<b.y+b.height))
    .sort((a,b)=>a.width*a.height-b.width*b.height);
}

export function recognizeFields({width,height,pixels,lines}) {
  if(![width,height].every(n=>Number.isInteger(n)&&n>=1&&n<=8192) ||
      width*height>4194304 || pixels.length!==4*width*height) throw Error('截图尺寸无效，请裁剪至 400 万像素左右。');
  if(lines.length>100) throw Error('文字过多，请裁剪到单个表单。');
  const boxes=controls(width,height,pixels),labels=[];
  for(const [text,confidence,{origin,size}] of lines) {
    const x=Math.max(0,Math.round(origin.x*width)),y=Math.max(0,Math.round((1-origin.y-size.height)*height));
    const w=Math.round(size.width*width),h=Math.round(size.height*height);
    const part={text,confidence,h};
    const box=boxes.find(b=>x+w/2>=b.x && x+w/2<=b.x+b.width && y+h/2>=b.y && y+h/2<=b.y+b.height);
    if(box) box.parts.push(part);
    else labels.push({x,y,width:Math.max(1,Math.min(width-x,w+12)),height:Math.max(12,h+4),type:'text',parts:[part]});
  }
  return [...boxes,...labels].sort((a,b)=>a.y-b.y||a.x-b.x).map(({parts,...b})=>{
    const reason=[];
    if(parts.some(p=>p.confidence<.72)||parts.length>1) reason.push('请核对文字');
    if(b.type==='input') reason.push(parts.length?'仅作占位提示':'空框类型待核对');
    if(b.type==='button') reason.push('未添加点击动作');
    const fontSize=Math.round(Math.max(9,Math.min(96,parts[0]?.h*.82 || b.height*.34)));
    return {...b,text:parts.map(p=>p.text).join(' '),fontSize,reason:reason.join(' · ')};
  });
}

export function formCommands({width,height,fields,existing=[]}) {
  const id=crypto.randomUUID(),names=new Set(existing);
  let name='截图表单';
  for(let i=2;names.has(name);i++) name='截图表单 ('+i+')';
  const commands=[{type:'addPage',page:{id,name,width:Math.max(100,width),height:Math.max(100,height),
    annotation:'根据截图中的位置和形状识别。请核对元件，按需补充校验、跳转与保存逻辑。'}}];
  for(const {type,text,x,y,width,height,color,fontSize,reason} of fields) {
    if(type==='ignore') continue;
    if(!['text','input','button'].includes(type)) throw Error('请选择支持的元件类型。');
    const style={fontSize};
    if(type==='input') Object.assign(style,{stroke:color||'#a1b4be',radius:6});
    if(type==='button'){
      const fill=color||'#116751';
      const [r,g,b]=fill.slice(1).match(/../g).map(h=>parseInt(h,16));
      Object.assign(style,{fill,strokeWidth:0,radius:6,color:(r*299+g*587+b*114)>150000?'#102036':'#ffffff'});
    }
    const label=text.trim()||(type==='input'&&commands.at(-1).node?.type==='text'?commands.at(-1).node.text:'');
    const node=makeNode(type,{x,y,width,height,text,style,...(label?{name:(type==='input'?'输入框 · '+label:label).slice(0,80)}:{}),
      annotation:['截图识别',reason,'未推断业务规则'].filter(Boolean).join(' · ')});
    commands.push({type:'addNode',pageId:id,node});
  }
  if(commands.length===1) throw Error('请至少保留一个元件。');
  return commands;
}
