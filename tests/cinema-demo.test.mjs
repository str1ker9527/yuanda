import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { DocumentEngine } from '../app/core/document.mjs';
import { exportHtml } from '../app/core/html-export.mjs';

test('放映室工程可重开，已售座位不可选，单选与换座共用一个跨页变量', async () => {
  const project = JSON.parse(await readFile(new URL('../samples/yuanda/周末放映室.yuanda', import.meta.url)));
  const snapshot = new DocumentEngine(project).getSnapshot();
  assert.deepEqual(snapshot, project);
  const [map, ticket] = snapshot.pages;
  const seats = map.nodes.filter(node => /^seat-[A-F][1-8]$/.test(node.id));
  assert.equal(seats.length, 48);
  assert.equal(seats.filter(node => node.disabled).length, 12);
  for (const node of seats) {
    if (node.disabled) { assert.deepEqual(node.interactions, []); continue; }
    const code = node.id.slice(5);
    assert.deepEqual(node.interactions[0].actions, [{ type:'setVariable', name:'seat', value:code }]);
    const mark = map.nodes.find(item => item.id === 'mark-' + code);
    assert.deepEqual(mark.bindings.visible, {op:'eq', args:[{op:'var', name:'seat'}, code]});
    assert.deepEqual(mark.interactions[0].actions, [{type:'setVariable', name:'seat', value:''}]);
  }
  assert.deepEqual(ticket.nodes.find(node => node.id === 'ticket-seat').bindings.text, {op:'var',name:'seat'});
  assert.equal(exportHtml(snapshot), await readFile(new URL('../exports/周末放映室.html', import.meta.url), 'utf8'));
});
