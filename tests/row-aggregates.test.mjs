import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateExpression, selectRepeaterPage, remapNodeReferences } from '../app/core/interaction-model.mjs';
import { DocumentEngine, createBlankProject, makeNode } from '../app/core/document.mjs';
import { exportHtml } from '../app/core/html-export.mjs';

const sum = { op: 'sumRows', repeaterId: 'series', column: 'draft' };
const columns = ['hour', 'draft'].map(key => ({key, label: key, type: 'string'}));
function series(samples) {
  const rows = samples.map((draft, index) => ({ id: 'r' + index, values: {hour: String(index).padStart(2,'0'), draft} }));
  return {rows, columns, filter: null, sort: null};
}
const total = data => evaluateExpression(sum, {nodes: new Map([['series', { repeater:data }]])});

test('全列合计随同一行反复更改更新，分页、筛选或逆序不缩小计算范围', () => {
  const data = series(Array(24).fill('100'));
  assert.equal(total(data), '2400');
  data.sort = {column: 'hour', descending: true};
  data.filter = {op: 'neq', args: [{op: 'item', column: 'hour'}, '00']};
  assert.deepEqual(selectRepeaterPage(data, {}, 1, 2).rows.map(r=>r.id), ['r23','r22']);
  for (const [value, expected] of [['104','2404'], ['103','2403'], ['100','2400']]) {
    data.rows[0].values.draft = value;
    assert.equal(total(data), expected);
  }
});

test('不同小数位精确合计，空白或无效值不可默认为零', () => {
  for (const [input, expected] of [
    [['2.1000','1.9','0.0001'], '4.0001'], [['-1.23','1.2'], '-0.03'],
    [['0.10','0.20'], '0.3'], [['1.05','-1.05'], '0'], [[], '0'],
    [['9007199254740991','0.01'], '9007199254740991.01'],
    [['100',''], null], [['100','--2'], null],
  ]) assert.equal(total(series(input)), expected);
});

const bind = expression => ({ type: 'updateNode', pageId: 'main', nodeId: 'summary', patch: { bindings: { text: expression } } });
function projectWithRows() {
  const project = createBlankProject('录入');
  const page = project.pages[0]; page.id = 'main';
  const repeater = makeNode('repeater', { id: 'series' });
  Object.assign(repeater.repeater, series(Array(24).fill('100')));
  page.nodes = [repeater, makeNode('text', { id: 'summary' })];
  return new DocumentEngine(project);
}

test('整列合计绑定可保存和导出，不存在的列要阻止提交', () => {
  const engine = projectWithRows();
  engine.apply([bind(sum)]);
  const snapshot = engine.getSnapshot();
  const reopened = new DocumentEngine(JSON.parse(JSON.stringify(snapshot))).getSnapshot();
  assert.deepEqual(reopened.pages[0].nodes[1].bindings.text, sum);
  assert.ok(exportHtml(reopened).includes('sumRows'));
  for (const bad of [{...sum,column:'no'}, {...sum,repeaterId:'summary'}]) {
    assert.throws(() => engine.apply([bind(bad)]), {code:'VALIDATION_ERROR'});
    assert.deepEqual(engine.getSnapshot(), snapshot);
  }
});

test('复制和删除列表时合计指向对应列表，不保留指向旧行的表达式', () => {
  const engine = projectWithRows();
  engine.apply([bind(sum)]);
  engine.apply([{ type:'removeNodes', pageId:'main', nodeIds:['series'] }]);
  assert.deepEqual(engine.getSnapshot().pages[0].nodes[0].bindings, {});
  engine.undo();
  assert.equal(remapNodeReferences(engine.getSnapshot().pages[0].nodes[1], new Map([['series', 'copy']])).bindings.text.repeaterId, 'copy');
  assert.deepEqual(engine.getSnapshot().pages[0].nodes[1].bindings.text, sum);
});

test('隐藏行也要检查，别行的输入不能替本行通过，修正后可继续', () => {
  const data = series(['100', '   ']);
  data.filter = {op:'eq', args:[{op:'item',column:'hour'},'00']};
  const invalid = {op:'anyRow',repeaterId:'series',where:{op:'isBlank',args:[{op:'item',column:'draft'}]}};
  const ctx = {nodes: {series:{repeater:data}}, item:{draft:'outside'}};
  assert.equal(evaluateExpression(invalid,ctx), true);
  data.rows[1].values.draft = '80';
  assert.equal(evaluateExpression(invalid,ctx), false);
  assert.equal(ctx.item.draft,'outside');
});

test('全表逐行条件可绑定和重命名变量，禁止嵌套跨行统计及拼错列名', () => {
  const engine = projectWithRows();
  const where = {op:'lt',args:[{op:'item',column:'draft'},{op:'var',name:'limit'}]};
  const rule = {op:'anyRow',repeaterId:'series',where};
  engine.apply([{type:'addVariable',variable:{name:'limit',type:'number',value:10}},bind(rule)]);
  engine.apply([{type:'updateVariable',name:'limit',patch:{name:'minimum'}}]);
  const snapshot = engine.getSnapshot();
  assert.equal(snapshot.pages[0].nodes[1].bindings.text.where.args[1].name,'minimum');
  for (const bad of [{op:'item',column:'unknown'}, sum, {...rule,where:true}]) {
    assert.throws(()=>engine.apply([bind({...rule,where:bad})]),{code:'VALIDATION_ERROR'});
    assert.deepEqual(engine.getSnapshot(),snapshot);
  }
  engine.apply([{type:'removeVariable',name:'minimum'}]);
  assert.deepEqual(engine.getSnapshot().pages[0].nodes[1].bindings, {});
});

test('MCP 能发现全列求和和逐行条件的参数格式', async () => {
  const { schema } = await import('../app/agent-schema.mjs');
  assert.ok(schema.expressions.references.includes('{op:"sumRows",repeaterId,column}'));
  assert.ok(schema.expressions.references.includes('{op:"anyRow",repeaterId,where}'));
});

test('日合计按十进制相减，保留方向和四位精度，不显示浮点尾差', () => {
  const diff = (a,b) => evaluateExpression({ op: 'decimalSubtract', args: [a,b] });
  assert.equal(diff('2640.24','2400'), '240.24');
  assert.equal(diff('2159.76','2400'), '-240.24');
  assert.equal(diff('2.1000', 2.1), '0');
  assert.equal(diff('1.0001',1), '0.0001');
  assert.equal(diff(0,'-0.1'), '0.1');
  assert.equal(diff('9007199254740991.1','9007199254740991'), '0.1');
  assert.equal(diff('',20),null);
});

test('精确减法能配置为绑定并能被 MCP 发现', async () => {
  const expr = { op: 'decimalSubtract', args: [sum,'2400'] };
  const engine = projectWithRows();
  engine.apply([bind(expr)]);
  const { schema } = await import('../app/agent-schema.mjs');
  assert.ok(schema.expressions.operators.includes('decimalSubtract'));
  assert.deepEqual(engine.getSnapshot().pages[0].nodes[1].bindings.text,expr);
});

test('MCP 明确区分可写绑定、可读属性和交互动作', async () => {
  const { schema } = await import('../app/agent-schema.mjs');
  assert.deepEqual(schema.bindingFields, ['text','value','checked','visible','paste']);
  assert.match(schema.structures.bindings, /setDisabled/);
  assert.match(schema.structures.bindings, /setError/);
  for (const key of ['disabled','selected','error']) {
    assert.ok(schema.expressions.nodeProperties.includes(key));
    assert.equal(schema.bindingFields.includes(key), false);
  }
});
