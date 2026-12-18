import test from 'node:test';
import assert from 'node:assert/strict';
import { DocumentEngine, createBlankProject, makeNode } from '../app/core/document.mjs';

function editor() {
  const project = createBlankProject();
  project.pages[0].id = 'p';
  project.pages[0].nodes = [makeNode('input', { id: 'field' }), makeNode('text', { id: 'title' })];
  return new DocumentEngine(project);
}
const update = (patch, nodeId = 'field') => ({ type: 'updateNode', pageId: 'p', nodeId, patch });
const field = engine => engine.getSnapshot().pages[0].nodes.find(node => node.id === 'field');

test('锁定后单独切换显隐不改变锁定、位置和内容，支持撤销重做', () => {
  const engine = editor();
  engine.apply([update({ locked: true })]);
  const locked = field(engine);
  engine.apply([update({ visible: false })]);
  assert.deepEqual(field(engine), { ...locked, visible: false });
  engine.undo();
  assert.deepEqual(field(engine), locked);
  engine.redo();
  assert.deepEqual(field(engine), { ...locked, visible: false });
  engine.apply([update({ visible: true })]);
  assert.deepEqual(field(engine), locked);
});

test('锁定下禁止混合修改和位移，失败的批次不保留已经切换的显隐', () => {
  const engine = editor();
  engine.apply([update({ locked: true })]);
  const before = engine.getSnapshot(), revision = engine.revision;
  for (const commands of [
    [update({ visible: false, x: 50 })],
    [update({ visible: false, text: '意外改写' })],
    [update({ visible: false, locked: false })],
    [update({ visible: false }), { type: 'moveNodes', pageId: 'p', nodeIds: ['field'], dx: 1, dy: 2 }]
  ]) {
    assert.throws(() => engine.apply(commands), { code: 'LOCKED' });
    assert.deepEqual(engine.getSnapshot(), before);
    assert.equal(engine.revision, revision);
  }
});

test('组或容器的锁定优先于元件自身的显隐及解锁操作', () => {
  for (const lockParent of [
    [{ type: 'groupNodes', pageId: 'p', groupId: 'g', nodeIds: ['field', 'title'] },
      { type: 'lockGroup', pageId: 'p', groupId: 'g', locked: true }],
    [{ type: 'createDynamicPanel', pageId: 'p', panelId: 'container', nodeIds: ['field'] },
      update({ locked: true }, 'container')]
  ]) {
    const engine = editor();
    engine.apply([lockParent[0], update({ locked: true }), lockParent[1]]);
    for (const patch of [{ visible: false }, { locked: false }]) {
      assert.throws(() => engine.apply([update(patch)]), { code: 'LOCKED' });
    }
    assert.equal(field(engine).visible, true);
    assert.equal(field(engine).locked, true);
  }
});

test('切换显隐不能绕过母版实例的关联保护', () => {
  const engine = editor();
  engine.apply([
    { type: 'createComponent', pageId: 'p', componentId: 'head', name: '页头', nodeIds: ['field', 'title'] },
    { type: 'insertComponent', pageId: 'p', componentId: 'head', instanceId: 'copy', x: 300, y: 60 }
  ]);
  const instanceNode = engine.getSnapshot().pages[0].groups.find(g => g.id === 'copy').nodeIds[0];
  assert.throws(() => engine.apply([update({ visible: false }, instanceNode)]), { code: 'COMPONENT_LINKED' });
});
