import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateExpression } from '../app/core/interaction-model.mjs';
import { createBlankProject, makeNode, DocumentEngine } from '../app/core/document.mjs';
import { exportHtml } from '../app/core/html-export.mjs';
import { schema } from '../app/agent-schema.mjs';

const field = { op: 'item', column: 'draft' };
const valid = { op: 'validDecimal', args: [field, 4, 0] };

test('校验当前行输入原文，超过四位小数不能被四舍五入后接受', () => {
  const check = draft => evaluateExpression(valid, { item: { draft } });
  assert.equal(check('1.00001'), false);
  assert.equal(check('1.0001'), true);
});

test('空值、负值、超量程或非十进制文本不能成为合法行值，零和合法修正可用', () => {
  for (const draft of ['', ' \t', null, false, -1, '-0.0001', '104.00000', '1e2', '0x01', '9'.repeat(350), '9007199254740993']) {
    assert.equal(evaluateExpression(valid, { item: { draft } }), false, String(draft));
  }
  for (const draft of [0, '0.0000', ' 104 ', 80, '2.1000']) {
    assert.equal(evaluateExpression(valid, { item: { draft } }), true, String(draft));
  }
  assert.equal(evaluateExpression({ op: 'validDecimal', args: ['-1.25', 2, -2] }), true);
  assert.equal(evaluateExpression({ op: 'validDecimal', args: ['0.1', 0, 0] }), false);
});

test('错误提示按行绑定，可保存、重开和导出。参数不全时原工程不变', () => {
  const project = createBlankProject('数字输入');
  const { id: pageId, nodes } = project.pages[0];
  nodes.push(makeNode('text', { id: 'issue', text: '请检查本行的数值' }));
  const engine = new DocumentEngine(project);
  const binding = expr => ({ type: 'updateNode', pageId, nodeId: 'issue',
    patch: { bindings: { visible: { op: 'not', args: [expr] } } } });
  engine.apply([
    { type: 'createRepeater', pageId, nodeId: 'records', nodeIds: ['issue'] },
    { type: 'setRepeaterData', pageId, nodeId: 'records',
      columns: [{ key: 'draft', label: '输入', type: 'string' }],
      rows: [{ id: 'a', values: { draft: '100' } }, { id: 'b', values: { draft: '80' } }] },
    binding(valid),
  ]);
  const snapshot = engine.getSnapshot();
  const reopened = new DocumentEngine(JSON.parse(JSON.stringify(snapshot))).getSnapshot();
  const { visible } = reopened.pages[0].nodes.find(n => n.id === 'issue').bindings;
  assert.equal(evaluateExpression(visible, { item: { draft: '' } }), true);
  assert.equal(evaluateExpression(visible, { item: { draft: '104' } }), false);
  assert.match(exportHtml(reopened), /请检查本行的数值/);
  assert.throws(() => engine.apply([binding({ op: 'validDecimal', args: [field] })]), { code: 'VALIDATION_ERROR' });
  assert.deepEqual(engine.getSnapshot(), snapshot);
});

test('外部编辑端能发现小数校验和三个参数的含义', () => {
  assert.ok(schema.expressions.operators.includes('validDecimal'));
  assert.match(schema.expressions.validDecimal, /value, maxDecimals, minimum/);
});
