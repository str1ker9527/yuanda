import test from 'node:test';
import assert from 'node:assert/strict';
import { recognizeFields, formCommands } from '../app/core/screenshot-form.mjs';
import { DocumentEngine,createBlankProject } from '../app/core/document.mjs';

function sample() {
  const width=260,height=220,pixels=new Uint8ClampedArray(width*height*4).fill(255);
  for(const top of [50,110,170]) for(let x=20;x<240;x++) for(let y=top;y<top+36;y++) {
    if(top===170 || x===20 || x===239 || y===top || y===top+35) pixels.set([17,100,86],4*(y*width+x));
  }
  const lines=[['姓名',.4,20,20],['请输入',1,28,60],['保存',1,110,180]].map(([s,c,x,y])=>
    [s,c,{origin:{x:x/width,y:1-(y+16)/height},size:{width:54/width,height:16/height}}]);
  return {width,height,pixels,lines};
}
test('detect a blank input, preserve tentative placeholder and mark low-confidence text',()=>{
  const fields=recognizeFields(sample());
  assert.deepEqual(fields.map(n=>[n.type,n.text]),[['text','姓名'],['input','请输入'],['input',''],['button','保存']]);
  assert.match(fields[0].reason,/核对/);
  assert.deepEqual(fields.slice(1).map(n=>[n.x,n.y,n.width,n.height]),[[20,50,220,36],[20,110,220,36],[20,170,220,36]]);
});
test('one undoable page, no screenshot, values, rules or ignored fields',()=>{
  const source=sample(), fields=recognizeFields(source);
  fields[0].text='<姓名>'; fields[2].type='ignore';
  const engine=new DocumentEngine(createBlankProject()),before=engine.getSnapshot();
  engine.apply(formCommands({...source,fields}));
  const page=engine.getSnapshot().pages.at(-1);
  assert.equal(page.nodes.length,3);
  assert.equal(page.nodes[0].text,'<姓名>');
  for(const node of page.nodes){
    assert.equal(node.src,''); assert.equal(node.value,'');assert.deepEqual(node.interactions,[]);
    assert.match(node.annotation,/截图/);
  }
  const retry=formCommands({...source,fields,existing:['截图表单','截图表单 (2)']});
  assert.equal(retry[0].page.name,'截图表单 (3)');
  assert.notEqual(retry[0].page.id,page.id);
  engine.undo();assert.deepEqual(engine.getSnapshot(),before);
  assert.throws(()=>formCommands({...source,fields:[]}),/保留/);
});
test('reject oversized, mismatched or crowded images instead of silently truncating',()=>{
  assert.throws(()=>recognizeFields({...sample(),width:9000}),/截图/);
  assert.throws(()=>recognizeFields({...sample(),pixels:new Uint8ClampedArray()}),/截图/);
  assert.throws(()=>recognizeFields({...sample(),lines:Array(101).fill(sample().lines[0])}),/裁/);
});
test('a card outline must not absorb labels or the captions of nested controls',()=>{
  const width=400,height=400,pixels=new Uint8ClampedArray(width*height*4).fill(255);
  function rectangle(x,y,w,h,solid=false) {
    for(let col=x;col<x+w;col++) for(let row=y;row<y+h;row++)
      if(solid||col===x||col===x+w-1||row===y||row===y+h-1)
        pixels.set([20,108,96],4*(row*width+col));
  }
  rectangle(20,20,360,180);rectangle(42,73,300,42);rectangle(42,128,300,42,true);
  const lines=['姓名','请输入','保存'].map((text,i)=>[text,1,{origin:{x:.15,y:1-([57,101,156][i])/height},size:{width:.12,height:.04}}]);
  const result=recognizeFields({width,height,pixels,lines});
  assert.deepEqual(result.map(n=>[n.type,n.text]),[['text','姓名'],['input','请输入'],['button','保存']]);
});
