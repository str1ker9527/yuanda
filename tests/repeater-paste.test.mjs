import assert from 'node:assert/strict';
import test from 'node:test';
import { DocumentEngine, createBlankProject, makeNode, validateProject } from '../app/core/document.mjs';
import { randomUUID } from 'node:crypto';
import { captureLibraryItem } from '../app/core/library-model.mjs';
import { schema } from '../app/agent-schema.mjs';

const value = { op: 'item', column: 'draft' };
const paste = { op: 'validDecimal', args: [{ op: 'event', name: 'value' }, 4, 0] };
const bind = (bindings, nodeId = 'cell') => ({ type: 'updateNode', pageId: 'home', nodeId, patch: { bindings } });
function fixture() {
  const project = createBlankProject('表格录入');
  const page = project.pages[0];
  page.id = 'home';
  const list = makeNode('repeater', { id: 'list' });
  Object.assign(list.repeater, {
    columns: [{ key: 'draft', type: 'string', label: '数量' }],
    rows: ['100', '80'].map((draft, i) => ({ id: 'r' + i, values: { draft } })),
    templateIds: ['cell', 'label'],
  });
  page.nodes = [list, makeNode('input', { id: 'cell', bindings: { value } }),
    makeNode('text', { id: 'label' }), makeNode('input', { id: 'outside' })];
  return new DocumentEngine(project);
}

test('行模板可单独启用多行粘贴校验，撤销、重开以及关闭后保留原值绑定', () => {
  const engine = fixture();
  const initial = engine.getSnapshot();
  engine.apply([bind({ value, paste })]);
  const saved = engine.getSnapshot();
  assert.deepEqual(saved.pages[0].nodes[1].bindings, { value, paste });
  assert.deepEqual(new DocumentEngine(JSON.parse(JSON.stringify(saved))).getSnapshot(), saved);
  engine.undo();
  assert.deepEqual(engine.getSnapshot(), initial);
  engine.redo();
  engine.apply([bind({ value })]);
  assert.deepEqual(engine.getSnapshot(), initial);
});

test('批量粘贴只接受行模板中的直接输入绑定，不允许未知列或无效表达式', () => {
  const engine = fixture();
  const original = engine.getSnapshot();
  for (const command of [
    bind({ value, paste }, 'label'),
    bind({ value, paste }, 'outside'),
    bind({ paste }),
    bind({ value: '固定值', paste }),
    bind({ value: { op: 'item', column: 'unknown' }, paste }),
    bind({ value, paste: { op: 'unknown', args: [] } }),
  ]) {
    assert.throws(() => engine.apply([command]), { code: 'VALIDATION_ERROR' });
    assert.deepEqual(engine.getSnapshot(), original);
  }
});

test('跨页复制单个行输入框时去掉失去归属的数据列与粘贴条件', () => {
  const engine = fixture();
  engine.apply([bind({ value, paste })]);
  const snapshot = engine.getSnapshot(), source = snapshot.pages[0];
  const fragment = { projectId: snapshot.id, sourceId: source.id, nodes: source.nodes,
    groups: source.groups, views: source.views, nodeIds: ['cell'] };
  engine.apply([{ type: 'addPage', page: { id: 'target' } }, { type: 'pasteFragment', pageId: 'target', fragment }]);
  assert.deepEqual(engine.getSnapshot().pages.find(page => page.id === 'target').nodes[0].bindings, {});
});

test('存入元件库时完整列表保留粘贴条件，单独的行输入框不再执行列粘贴', () => {
  const engine = fixture();
  engine.apply([bind({ value, paste })]);
  const capture = id => captureLibraryItem(engine.getSnapshot(), { pageId: 'home', nodeIds: [id], name: '单元格', description: '' },
    { uuid: randomUUID, createBlankProject, validateProject }).item.project.pages[0].nodes.find(n => n.type === 'input');
  assert.deepEqual(capture('list').bindings, { value, paste });
  assert.deepEqual(capture('cell').bindings, {});
});

test('MCP 发现说明包含逐格校验输入、整批拒绝以及行级通知约定', () => {
  const guide = schema.structures.repeaterPaste;
  assert.match(guide, /bindings\.paste/);
  assert.match(guide, /event\.value/);
  assert.match(guide, /input/);
  assert.match(guide, /整批/);
});
