import test from 'node:test';
import assert from 'node:assert/strict';
import { createClickThrough } from '../app/core/starter.mjs';
import { DocumentEngine } from '../app/core/document.mjs';
import { readTarget, checkTarget, replacement } from '../app/core/selection-assistant.mjs';
import { parseResult, promptFor } from '../app/selection-assistant.mjs';

const setup=()=>({project:createClickThrough(),selection:{pageId:'intro',nodeIds:['starter-next']},revision:0});
test('only the current text and instruction appear in the rewrite prompt',()=>{
  const state=setup(),target=readTarget(state);
  const prompt=promptFor(target.text,'改成四个字');
  assert.ok(prompt.includes('预约参加')&&prompt.includes('改成四个字'));
  for(const extra of ['starter-next','周末读书会',state.project.id])assert.ok(!prompt.includes(extra));
  assert.throws(()=>promptFor(target.text,' '));
  assert.throws(()=>promptFor(target.text,'x'.repeat(501)));
});
test('model output cannot choose another target, command, or a tool',()=>{
  const answer=data=>JSON.stringify({type:'item.completed',item:{type:'agent_message',text:JSON.stringify(data)}});
  const result=answer({text:'去报名'})+'\n{"type":"turn.completed"}';
  assert.equal(parseResult(result),'去报名');
  assert.throws(()=>parseResult(answer({text:'OK',id:'other'})+'\n{"type":"turn.completed"}'));
  assert.throws(()=>parseResult(answer({text:'incomplete'})));
  assert.throws(()=>parseResult('{"type":"item.completed","item":{"type":"command_execution"}}\n'+result));
});
test('revision, file, selection and rich text are guarded even when the node ID remains valid',()=>{
  const state=setup(),target=readTarget(state);
  for(const update of [{revision:1},{project:{...state.project,id:'other'}},{selection:{pageId:'intro',nodeIds:['intro-title']}}])
    assert.throws(()=>checkTarget({...state,...update},target),/变化/);
  assert.throws(()=>readTarget({...state,selection:{pageId:'intro',nodeIds:[]}}));
  const n=state.project.pages[0].nodes.find(n=>n.id===target.nodeId);
  n.locked=true;assert.throws(()=>readTarget(state));n.locked=false;
  n.richText={};assert.throws(()=>readTarget(state));
});
test('one text change, preserved business logic and one undo',()=>{
  const state=setup(),engine=new DocumentEngine(state.project);
  const target=readTarget(state);
  assert.throws(()=>replacement(target,target.text));assert.throws(()=>replacement(target,''));
  engine.apply(replacement(target,'报名参加'),{expectedRevision:target.revision});
  const expected=structuredClone(state.project);
  expected.pages[0].nodes.find(n=>n.id===target.nodeId).text='报名参加';
  assert.deepEqual(engine.getSnapshot(),expected);
  engine.undo();assert.deepEqual(engine.getSnapshot(),state.project);
});
test('do not offer a rewrite when a runtime binding would mask the edit',()=>{
  const state=setup(),n=state.project.pages[0].nodes.find(n=>n.id==='starter-next');
  n.bindings={text:'来自数据源'};
  assert.throws(()=>readTarget(state),/绑定/);
});
