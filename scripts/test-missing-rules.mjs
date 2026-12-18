/** A deterministic replay of the fictional product review in docs/业务遗漏确认.md.
 * Does not invoke an AI service. The decisions and scope checks are test fixtures. */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DocumentEngine, createBlankProject, makeNode } from '../app/core/document.mjs';
import { chooseInteractionCases, evaluateExpression } from '../app/core/interaction-model.mjs';
import { exportHtml } from '../app/core/html-export.mjs';

const base = { op:'node', nodeId:'base', property:'value' };
const op = (op, ...args) => ({op, args});
const click = (targetId, value, condition=null) => ({
  event:'click', condition, actions:[{type:'setText', targetId, value}]
});
const node = (project, id) => project.pages[0].nodes.find(item => item.id === id);
export const message = '偏差不适用（基准为 0）';

export function makeReviewDemo() {
  const project = createBlankProject('次日复核 · 虚构演示');
  project.id = 'synthetic-gap-check';
  const page = project.pages[0];
  Object.assign(page, {id:'review', name:'次日复核', width:900, height:550, background:'#f4f7fa'});
  const add = (type, id, text, x, y, width, height, style, extra={}) =>
    page.nodes.push(makeNode(type, {id, name:id, text, x, y, width, height, style, ...extra}));
  const body = {fontSize:18, color:'#16354d'};
  const button = {fontSize:18, color:'#ffffff', fill:'#146359', stroke:'#146359', radius:8};
  add('text', 'heading', '次日负荷复核', 52, 40, 460, 45, {fontSize:27, color:'#183345'});
  add('text', 'label', '基准负荷  ·  MWh', 54, 130, 245, 40, body);
  add('input', 'base', '', 52, 178, 248, 54, {fontSize:20}, {inputType:'number', value:'100'});
  add('text', 'fixed', '预测负荷  ·  MWh', 390, 130, 240, 40, body);
  add('text', 'forecast', '120', 390, 178, 240, 54, {fontSize:22});
  const percent = op('concat', '偏差 ', op('div', op('mul', op('sub', 120, base), 100), base), '%');
  add('button', 'calculate', '计算偏差', 52, 274, 181, 55, button,
      {interactions:[click('feedback', percent, op('gt', base, 0))]});
  add('text', 'feedback', '等待计算', 265, 274, 570, 55, body);
  add('button', 'save', '模拟保存', 52, 372, 181, 55, button,
      {interactions:[click('saved', '保存成功（模拟）')]});
  add('text', 'saved', '尚未保存', 265, 372, 570, 55, body);
  add('text', 'note', '仅演示交互，数据不会提交。', 52, 464, 580, 42, {fontSize:15, color:'#436071'});
  return new DocumentEngine(project).getSnapshot();
}

// Only the explicitly accepted zero branch belongs in this demo batch.
export function approvedCommands(project, decision) {
  assert.equal(project.id, 'synthetic-gap-check');
  assert.equal(project.pages[0].id, 'review');
  if (decision !== '1B') return [];
  const original = node(project, 'calculate').interactions;
  assert.equal(original.length, 1, 'Re-read the existing rules before proposing another change');
  const zero = op('and', op('validDecimal', base, 0, 0), op('eq', op('decimalSubtract', base, 0), '0'));
  const added = {event:'click', name:'', caseMode:'if', enabled:true, condition:zero,
    actions:[{type:'setText', targetId:'feedback', value:message}]};
  return [{type:'updateNode', pageId:'review', nodeId:'calculate',
    patch:{interactions:[...structuredClone(original), added]}}];
}

function calculate(project, value, previous) {
  const context = {nodes:{base:{value}}};
  const cases = chooseInteractionCases(node(project, 'calculate').interactions, 'click', context);
  assert.ok(cases.length <= 1);
  return cases.length ? evaluateExpression(cases[0].actions[0].value, context) : previous;
}

async function replay() {
  const original = makeReviewDemo();
  const engine = new DocumentEngine(original);
  const revision = engine.revision;
  for (const state of [undefined, 'pending', 'rejected', '2A', '3A']) {
    assert.deepEqual(approvedCommands(original, state), []);
  }
  const twenty = calculate(original, '100', '等待计算');
  assert.equal(twenty, '偏差 20%');
  assert.equal(calculate(original, '0', twenty), twenty, 'The incomplete demo keeps a stale percentage');
  const commands = approvedCommands(original, '1B');
  const checked = new DocumentEngine(original).apply(commands);
  assert.deepEqual(engine.getSnapshot(), original);
  assert.equal(engine.revision, revision);
  assert.throws(() => engine.apply(commands, {expectedRevision:revision + 1}), {code:'REVISION_CONFLICT'});
  assert.deepEqual(engine.getSnapshot(), original);
  const updated = engine.apply(commands, {expectedRevision:revision});
  assert.deepEqual(updated, checked);
  const unchanged = structuredClone(updated);
  const added = node(unchanged, 'calculate').interactions.pop();
  assert.deepEqual(unchanged, original);
  assert.deepEqual(added.actions, [{type:'setText',targetId:'feedback',value:message}]);
  for (const input of ['0', '00']) assert.equal(calculate(updated, input, twenty), message);
  for (const input of ['', ' ', '-1', 'abc']) assert.equal(calculate(updated, input, '未处理'), '未处理');
  for (const [value, expected] of [['100', twenty], ['120', '偏差 0%'], ['150', '偏差 -20%']]) {
    assert.equal(calculate(updated, value, message), expected);
  }
  assert.deepEqual(engine.undo(), original);
  assert.equal(engine.canUndo, false);
  assert.deepEqual(engine.redo(), updated);
  assert.deepEqual(new DocumentEngine(JSON.parse(JSON.stringify(updated))).getSnapshot(), updated);
  const html = exportHtml(updated);
  assert.ok(html.includes(message));
  for (const text of ['基准负荷为 0，无法计算偏差', '请重新计算', '保存失败（模拟）']) assert.ok(!html.includes(text));
  console.log('模拟决策回归通过。仅新增零值提示，保存逻辑保持原样，一次撤销恢复。');
  if (process.argv.includes('--demo')) {
    const local = fileURLToPath(new URL('../.local/', import.meta.url));
    await mkdir(local, {recursive:true});
    const directory = await mkdtemp(path.join(local, 'missing-rules-'));
    for (const [file, content] of [['before.yuanda', original], ['accepted.yuanda', updated], ['accepted.html', html]]) {
      await writeFile(path.join(directory, file), typeof content==='string' ? content : JSON.stringify(content, null, 2), {flag:'wx'});
    }
    console.log(directory);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await replay();
