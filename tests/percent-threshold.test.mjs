import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateExpression } from '../app/core/interaction-model.mjs';
import { createBlankProject, makeNode, DocumentEngine } from '../app/core/document.mjs';
import { exportHtml } from '../app/core/html-export.mjs';
import { schema } from '../app/agent-schema.mjs';

const op = (op, ...args) => ({ op, args });
const outside = (value, base, percent) => evaluateExpression(op('outsidePercent', value, base, percent));

test('恰好偏离 5% 不越界，不受浮点误差影响', () => {
  assert.equal(outside('2.1', 2, 5), false);
  assert.equal(outside('1.9000', 2, 5), false);
  assert.equal(outside('2.1001', 2, 5), true);
  assert.equal(outside('1.8999', 2, 5), true);
});

test('十进制文本保留有效位，超出安全范围的数字和异常格式拒绝比较', () => {
  for (const value of [null, false, '', '  ', '0x64', '1e2', '12.3.', Number.MAX_VALUE, 2 ** 53,
    '9'.repeat(65), '0.' + '0'.repeat(64) + '1']) {
    assert.equal(outside(value, 100, 5), null, String(value));
    assert.equal(outside(105, value, 5), null, String(value));
    assert.equal(outside(105, 100, value), null, String(value));
  }
  assert.equal(outside(100, 100, -1), null);
  assert.equal(outside('9457559217478040.55', '9007199254740991', 5), false);
  assert.equal(outside('9457559217478040.5501', '9007199254740991', 5), true);
});

test('上下界、零基准、方向和阈值小数直接按原值判断', () => {
  for (const [value, base, threshold, expected] of [
    ['95', 100, 5, false], ['105', 100, 5, false],
    ['94.99', 100, 5, true], ['105.01', 100, 5, true],
    ['0.0000', 0, 5, false], ['0.0001', 0, 5, true],
    [0, '0.0001', 100, false], ['-105', -100, 5, false], ['-105.01', -100, 5, true],
    [' 1.009 ', '1', '0.9', false], ['1.0091', '1', '0.9', true],
    ['2160', '2400', 10, false], ['2640', '2400', 10, false],
    ['2159.76', '2400', 10, true], ['2640.24', '2400', 10, true],
  ]) assert.equal(outside(value, base, threshold), expected, [value, base, threshold].join('/'));
});

test('只读取本行说明，换行、全角空白或缺失不能解除越界提示', () => {
  const field = column => ({ op: 'item', column });
  const required = op('and', op('outsidePercent', field('current'), 100, 5), op('isBlank', field('reason')));
  const check = (current, reason) => evaluateExpression(required, { item: { current, reason } });
  for (const blank of ['', '　\t\n ', null, undefined]) assert.equal(check(105.01, blank), true);
  assert.equal(check(105.01, '  已补充  '), false);
  assert.equal(check(94.99, '0'), false);
  assert.equal(check(105, ' '), false);
  assert.equal(check(105.01, ''), true);
  assert.equal(evaluateExpression(op('isBlank', false)), false);
  assert.equal(evaluateExpression(op('isBlank', 0)), false);
});

test('阈值与空值表达式可以修改、撤销、重开及导出，错误参数不会改写工程', () => {
  const project = createBlankProject('偏差判断');
  const { id: pageId, nodes } = project.pages[0];
  nodes.push(makeNode('text', { id: 'warning', text: '请补充说明' }));
  const engine = new DocumentEngine(project);
  const bind = visible => ({ type: 'updateNode', pageId, nodeId: 'warning', patch: { bindings: { visible } } });
  const expression = limit => op('and', op('outsidePercent', '105.01', 100, limit), op('isBlank', ' '));
  const read = () => evaluateExpression(engine.getSnapshot().pages[0].nodes[0].bindings.visible);
  engine.apply([bind(expression(5))]);
  assert.equal(read(), true);
  engine.apply([bind(expression(6))]);
  assert.equal(read(), false);
  engine.undo();
  assert.equal(read(), true);
  const original = engine.getSnapshot();
  const reopened = new DocumentEngine(JSON.parse(JSON.stringify(original))).getSnapshot();
  assert.deepEqual(reopened, original);
  assert.match(exportHtml(reopened), /请补充说明/);
  for (const bad of [op('outsidePercent', 5, 5), op('outsidePercent', 5, 5, 5, 5), op('isBlank'), op('isBlank', 1, 2)]) {
    assert.throws(() => engine.apply([bind(bad)]), { code: 'VALIDATION_ERROR' });
    assert.deepEqual(engine.getSnapshot(), original);
  }
});

test('外部编辑端可发现百分数的参数顺序、零基准和空白判定', () => {
  const expressions = schema.expressions;
  assert.ok(expressions.operators.includes('outsidePercent'));
  assert.ok(expressions.operators.includes('isBlank'));
  assert.match(expressions.outsidePercent, /value, base, percent/);
  assert.match(expressions.outsidePercent, /5%/);
  assert.match(expressions.outsidePercent, /zero base/i);
  assert.match(expressions.isBlank, /whitespace/);
});
