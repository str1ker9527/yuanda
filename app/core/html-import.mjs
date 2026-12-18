// Never insert the source document into the editor. The detached template
// admits only static structure and never evaluates its CSS.
const elements=['title','style','form','main','article','section','aside','header','footer','div','span','strong','b','i','em','small','br','fieldset','legend','h1','h2','h3','p','label','input','textarea','button'];
const attributes=['id','class','style','type','placeholder','value','readonly','hidden'];
const controls='input,textarea,button';
const captions='h1,h2,h3,legend,p,label';
const plainText=element=>(element.textContent||'').replace(/\s+/g,' ').trim();

// Only single type, class or ID selectors. No URL handling, expressions or
// CSS evaluation. Emit numbers and hex colors instead of source strings.
function staticStyles(fragment,warnings){
  const rules=new Map(),unsupported=()=>warnings.add('复杂样式或布局已简化为单列。');
  const dimensions={'width':[32,1800],'height':[12,720],'padding':[0,160],'gap':[0,96],
    'margin-top':[0,120],'margin-bottom':[0,120],'font-size':[8,96],'border-radius':[0,120]};
  const declarations=raw=>{
    const values={};
    for(const entry of raw.split(';')){
      if(!entry.trim())continue;
      const colon=entry.indexOf(':'),key=entry.slice(0,colon).trim().toLowerCase();
      const value=entry.slice(colon+1).trim().toLowerCase();
      if(Object.hasOwn(dimensions,key)&&/^(?:0|\d{1,4}(?:\.\d+)?px)$/.test(value)){
        const [min,max]=dimensions[key],number=parseFloat(value);
        if(number>=min&&number<=max){values[key]=number;continue;}
      }
      if(['color','background','background-color','border-color'].includes(key)&&/^#(?:[\da-f]{3}|[\da-f]{6})$/.test(value)){
        values[key==='background'?'background-color':key]=value.length===4?value.replace(/[\da-f]/g,d=>d+d):value;
        continue;
      }
      if(key==='font-weight'&&/^[1-9]00$/.test(value)){values[key]=Number(value);continue;}
      if(key==='display'&&value==='none'){values.hidden=true;continue;}
      unsupported();
    }
    return values;
  };
  for(const tag of fragment.querySelectorAll('style')){
    for(const block of tag.textContent.split('}')){
      if(!block.trim())continue;
      const split=block.indexOf('{'),key=block.slice(0,split).trim();
      if(split<0||!/^([.#]?[\w-]+)$/.test(key)){unsupported();continue;}
      rules.set(key,{...rules.get(key),...declarations(block.slice(split+1))});
    }
    tag.remove();
  }
  return item=>{
    if(!item.localName)return {};
    const values={...rules.get(item.localName)};
    for(const name of item.classList)Object.assign(values,rules.get('.'+name));
    return Object.assign(values,rules.get('#'+item.id),declarations(item.getAttribute('style')||''));
  };
}

export async function readHtmlForm(file) {
  if(!/\.html?$/i.test(file.name))throw Error('请选择 .html 或 .htm 文件。');
  if(file.size>512*1024)throw Error('文件超过 512 KiB。请只保留需要导入的表单。');
  let source;
  try{source=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());}
  catch{throw Error('无法读取。请将表单保存为 UTF-8 编码后重试。');}
  const template=document.implementation.createHTMLDocument().createElement('template');
  template.setHTML(source,{sanitizer:{elements,attributes}});
  const fragment=template.content;
  if(fragment.querySelectorAll('*').length>2000)throw Error('结构过于复杂，请简化表单。');
  for(const item of fragment.querySelectorAll('[hidden]'))item.remove();
  const forms=fragment.querySelectorAll('form');
  if(forms.length>1)throw Error('一次只能导入一张表单，请拆分多个表单后重试。');
  const form=forms[0]||fragment;
  const fields=form.querySelectorAll(captions+','+controls);
  if(fields.length>120)throw Error('表单包含的元件超过 120 个，请拆分后重试。');
  const nodes=[],warnings=new Set();
  // Diagnostics only. Safety relies on the allowlist above and the typed
  // fields below, never on matching raw markup with regular expressions.
  if(/<script\b|\bon[a-z]+\s*=|javascript:/i.test(source))warnings.add('脚本与事件处理程序未恢复。');
  if(/<(?:link|img|audio|video|svg|iframe|embed|object|a)\b|@import\b|url\s*\(/i.test(source))warnings.add('未加载外部资源、媒体或链接。');
  if(/\b(?:action|formaction|method|pattern|required|disabled)\b|type\s*=\s*["']?(?:submit|reset)\b/i.test(source))warnings.add('表单提交、重置或校验规则需手动设置。');
  if(/<(?:select|datalist|canvas|template|output)\b|\shidden\b/i.test(source))warnings.add('已跳过隐藏内容或未支持的控件。');
  const styles=staticStyles(fragment,warnings);
  for(const item of fragment.querySelectorAll('*')){
    if(styles(item).hidden){item.remove();warnings.add('未导入隐藏内容。');}
  }
  const layout=styles(form),padding=layout.padding??32,gap=layout.gap??12;
  let y=padding,width=layout.width??360;
  for(const item of fields){
    if(!fragment.contains(item))continue;
    const css=styles(item);
    let type='text',text='';
    if(item.matches(captions)){
      const copy=item.cloneNode(true);
      for(const child of copy.querySelectorAll(controls+','+captions+',style'))child.remove();
      text=plainText(copy);
      if(!text)continue;
    }else if(item.matches('button,input[type=submit i],input[type=button i]')){
      type='button';text=item.localName==='input'?item.value:plainText(item);
      if(!text){warnings.add('已跳过无文字按钮。');continue;}
    }else{
      if(item.localName==='input'&&!['text','email','tel','search','url','number','date'].includes(item.type)){
        warnings.add('未导入隐藏、密码或不支持的输入类型。');continue;
      }
      type=item.localName;text=item.placeholder;
    }
    const heading=item.matches('h1,h2,h3'),fontSize=css['font-size']??(heading?24:14);
    const style={fontSize,fontWeight:css['font-weight']??(heading?600:type==='button'?500:400)};
    if(css.color)style.color=css.color;
    if(css['background-color'])style.fill=css['background-color'];
    if(css['border-color'])style.stroke=css['border-color'];
    if(css['border-radius']!==undefined)style.radius=css['border-radius'];
    const itemWidth=css.width??layout.width??360;
    const lines=Math.max(1,Math.ceil(text.length*fontSize/itemWidth));
    const height=css.height??(type==='text'?Math.ceil(fontSize*1.6)*lines:type==='textarea'?96:44);
    y+=css['margin-top']??0;
    const node={id:crypto.randomUUID(),type,text,x:padding,y,width:itemWidth,height,style};
    width=Math.max(width,itemWidth);
    if(type==='input'||type==='textarea'){
      node.value=item.value;
      node.readOnly=item.readOnly;
      if(type==='input')node.inputType=item.type;
    }
    node.name=(text||({input:'输入框',textarea:'多行输入'})[type]||'元件').slice(0,80);
    nodes.push(node);y+=node.height+gap+(css['margin-bottom']??0);
  }
  if(!nodes.some(n=>n.type!=='text'))throw Error('没有找到可导入的输入框或按钮。请使用静态表单。');
  if(y+padding-gap>20000)throw Error('表单过高，请拆分后重试。');
  const title=fragment.querySelector('title');
  const name=(title&&plainText(title)||file.name.replace(/\.html?$/i,'')||'导入的表单').slice(0,160);
  return {page:{id:crypto.randomUUID(),name,width:Math.max(180,width+2*padding),height:Math.max(y+padding-gap,180),background:layout['background-color']||'#ffffff',nodes},warnings:[...warnings]};
}
