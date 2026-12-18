import test from 'node:test';
import assert from 'node:assert/strict';
import { createBlankProject, DocumentEngine, makeNode } from '../app/core/document.mjs';
import { schema } from '../app/agent-schema.mjs';

function fixture() {
  const project = createBlankProject();
  project.pages[0].id = 'entry';
  project.pages[0].nodes = [makeNode('repeater', { id: 'list' }), makeNode('text', { id: 'title' })];
  return project;
}
const list = project => project.pages[0].nodes[0].repeater;
const retention = enabled => ({ type: 'setRepeaterRetention', pageId: 'entry', nodeId: 'list', enabled });

test('旧文件默认重置，跨页保留只改变列表设置，能撤销、重做并重开', () => {
  const legacy = fixture();
  delete list(legacy).retainRowsOnNavigate;
  const editor = new DocumentEngine(legacy), before = editor.getSnapshot();
  assert.equal(list(before).retainRowsOnNavigate ?? false, false);
  assert(!Object.hasOwn(list(legacy), 'retainRowsOnNavigate'));
  const expected = structuredClone(before);
  list(expected).retainRowsOnNavigate = true;
  assert.deepEqual(editor.apply([retention(true)]), expected);
  assert.deepEqual(editor.undo(), before);
  assert.deepEqual(editor.redo(), expected);
  const reopened = new DocumentEngine(JSON.parse(JSON.stringify(editor.getSnapshot())));
  assert.deepEqual(reopened.getSnapshot(), expected);
  assert.deepEqual(reopened.apply([retention(false)]), before);
});

test('保留开关拒绝无效类型、锁定目标及非列表，撤销失败批次内的前序修改', () => {
  for (const invalid of [null, 1, 'true']) {
    const project = fixture();
    list(project).retainRowsOnNavigate = invalid;
    assert.throws(() => new DocumentEngine(project), /跨页保留/);
  }
  const editor = new DocumentEngine(fixture());
  const first = editor.getSnapshot();
  for (const invalid of [retention('yes'), { ...retention(true), nodeId: 'title' }]) {
    assert.throws(() => editor.apply([retention(true), invalid]));
    assert.deepEqual(editor.getSnapshot(), first);
    assert.equal(editor.revision, 0);
  }
  editor.apply([{ type: 'updateNode', pageId: 'entry', nodeId: 'list', patch: { locked: true } }]);
  assert.throws(() => editor.apply([retention(true)]), { code: 'LOCKED' });
});

test('数据行设置可通过编辑器视图命令和母版命令独立提交', () => {
  const editor = new DocumentEngine(fixture());
  const settings = { type: 'viewCommands', pageId: 'entry', viewId: null, scope: 'current', commands: [retention(true)] };
  assert.equal(list(editor.apply([settings])).retainRowsOnNavigate, true);
  const state = editor.apply([{ type: 'createComponent', componentId: 'master', pageId: 'entry', nodeIds: ['list'], name: '通用表' }]);
  const scoped = { ...retention(false), pageId: 'master', nodeId: state.components[0].nodes[0].id };
  const result = editor.apply([{ type: 'componentCommands', componentId: 'master', commands: [scoped] }]);
  assert(!result.components[0].nodes[0].repeater.retainRowsOnNavigate);
  assert(list(result).retainRowsOnNavigate);
});

test('本地 Agent 与 MCP 可发现跨页保留命令、结构字段及默认值', () => {
  assert(schema.commands.includes('setRepeaterRetention {pageId,nodeId,enabled:boolean}'));
  assert.match(schema.structures.repeater, /retainRowsOnNavigate\?:boolean/);
  assert.match(JSON.stringify(schema), /retainRowsOnNavigate 默认关闭/);
});

test('未启用跨页保留的旧列表回存时不添加旧版无法识别的字段', () => {
  const legacy = fixture();
  delete list(legacy).retainRowsOnNavigate;
  const editor = new DocumentEngine(legacy);
  const roundtrip = () => list(JSON.parse(JSON.stringify(editor.getSnapshot())));
  const compatible = list(legacy);
  assert.deepEqual(roundtrip(), compatible);
  editor.apply([retention(true)]);
  assert.equal(roundtrip().retainRowsOnNavigate, true);
  editor.apply([retention(false)]);
  assert.deepEqual(roundtrip(), compatible);
  assert.equal(Object.hasOwn(list(fixture()), 'retainRowsOnNavigate'), false);
});
