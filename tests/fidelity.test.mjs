import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DocumentEngine, validateProject} from '../app/core/document.mjs';

const original = JSON.parse(readFileSync(new URL('../samples/yuanda/周末放映室.yuanda',import.meta.url)));
const switchTo = fidelity => ({type:'setProjectFidelity',fidelity});

test('切换只影响工程档位，缺省高保真保持旧文件，低档手改跨存盘及切回仍有效', () => {
  const engine = new DocumentEngine(original);
  const high = engine.getSnapshot();
  assert.equal(high.pages.length,2);
  assert.deepEqual(high,original);
  assert.equal(Object.hasOwn(high,'fidelity'),false);
  assert.deepEqual(engine.apply([switchTo('high')]),high);
  assert.equal(engine.revision,0);
  const low = engine.apply([switchTo('low')]);
  assert.deepEqual(low,{...high,fidelity:'low'});
  assert.deepEqual(engine.apply([switchTo('low')]),low);
  assert.equal(engine.revision,1);
  const changes = [{type:'updateNode',pageId:'screen',nodeId:'confirm',patch:{text:'确定座位',style:{fill:'#4064DA',radius:7}}}];
  const edited = engine.apply(changes);
  const expected = new DocumentEngine(original).apply(changes);
  const reopened = new DocumentEngine(JSON.parse(JSON.stringify(edited)));
  assert.deepEqual(reopened.getSnapshot(),{...expected,fidelity:'low'});
  const medium = reopened.apply([switchTo('medium')]);
  assert.deepEqual(medium,{...expected,fidelity:'medium'});
  assert.deepEqual(reopened.undo(),edited);
  assert.deepEqual(reopened.redo(),medium);
  assert.deepEqual(reopened.apply([switchTo('high')]),expected);
  assert.deepEqual(reopened.undo(),medium);
  assert.deepEqual(reopened.redo(),expected);
});

test('非法档位、过期提交、嵌套命令整批回滚，显式高档读取后省略', () => {
  const engine = new DocumentEngine(original);
  for (const fidelity of ['draft', 0, null, true, {}, 'High', undefined]) {
    assert.throws(()=>validateProject({...original,fidelity}),/保真度/);
    assert.throws(()=>engine.apply([{type:'renameProject',name:'不得写入'},switchTo(fidelity),switchTo('high')]),/保真度/);
  }
  for (const command of [
    {type:'setProjectFidelity'},
    {...switchTo('low'),pageId:'screen'},
    {type:'viewCommands',pageId:'screen',viewId:null,scope:'all',commands:[{...switchTo('low'),pageId:'screen'}]}
  ]) assert.throws(()=>engine.apply([command]));
  assert.equal(engine.revision,0);
  assert.equal(engine.canUndo,false);
  assert.deepEqual(engine.getSnapshot(),original);
  const low = engine.apply([switchTo('low')],{expectedRevision:0});
  assert.throws(()=>engine.apply([switchTo('high')],{expectedRevision:0}),{code:'REVISION_CONFLICT'});
  assert.deepEqual(engine.getSnapshot(),low);
  assert.deepEqual(new DocumentEngine({...original,fidelity:'high'}).getSnapshot(),original);
});

test('MCP 公开工程档位与命令，RP 不静默丢弃低中档外观', async () => {
  const {schema} = await import('../app/agent-schema.mjs');
  const {getRpExportStatus} = await import('../app/core/rp-export.mjs');
  assert.ok(schema.schemaRevision >= 20);
  assert.ok(schema.projectFields.includes('fidelity'));
  assert.ok(schema.commands.some(value=>value.startsWith('setProjectFidelity ')));
  for (const level of ['low','medium','high']) assert.match(schema.fidelity,new RegExp(level));
  for (const level of ['low','medium']) assert.match(JSON.stringify(getRpExportStatus({...original,fidelity:level})),/保真度/);
  assert.doesNotMatch(JSON.stringify(getRpExportStatus(original)),/保真度/);
});

test('展示映射不改原始样式、透明度、布局、图片及状态对比', async () => {
  const {fidelityStyle,fidelityColor} = await import('../app/core/style-renderer.mjs');
  const style = original.pages[0].nodes.find(n=>n.id==='confirm').style;
  const withGradient = original.pages[0].nodes.find(n=>n.id==='screen-art-sky').style;
  const saved = structuredClone([style,withGradient]);
  assert.equal(fidelityStyle(style,'high'),style);
  assert.equal(fidelityStyle(style),style);
  const low = fidelityStyle(style,'low'), medium = fidelityStyle(style,'medium');
  assert.equal(low.radius,0);
  assert.ok(medium.radius>0 && medium.radius<style.radius);
  assert.equal(new Set([low.fill,medium.fill,style.fill]).size,3);
  assert.match(low.fill,/^#([a-f0-9]{2})\1\1$/i);
  for (const level of ['low','medium']) {
    const flat = fidelityStyle(withGradient,level);
    assert.equal(flat.fillPaint,null);
    const gradient = {type:'linear',angle:90,stops:[{color:'#000',opacity:1,offset:0},{color:'#FFF',opacity:1,offset:1}]};
    const midpoint = fidelityStyle({...style, fillPaint:gradient},level);
    assert.equal(midpoint.fill,'#808080','纯色近似需顾及渐变两端');
    gradient.stops[0].opacity = 0;
    assert.equal(fidelityStyle({...style,fillPaint:gradient},level).fillPaint.stops[0].opacity,0);
    assert.equal(fidelityColor('transparent',level),'transparent');
    assert.equal(fidelityColor('#1234',level).slice(-2),'44');
    assert.equal(fidelityColor('#FF113380',level).slice(-2),'80');
    assert.equal(fidelityStyle(style,level).fontSize,style.fontSize);
    assert.deepEqual(fidelityStyle(style,level).padding,style.padding);
    const photo = {type:'image',src:'image-data'};
    assert.equal(fidelityStyle({...style,fillPaint:photo},level).fillPaint,photo);
    const seats=['seat-A1','seat-A3','mark-A1'].map(id=>original.pages[0].nodes.find(n=>n.id===id));
    assert.equal(new Set(seats.map(n=>fidelityStyle(n.style,level).fill)).size,3);
    assert.notEqual(fidelityColor(style.fill,level),fidelityColor('#07584C',level));
  }
  assert.deepEqual([style,withGradient],saved);
});
