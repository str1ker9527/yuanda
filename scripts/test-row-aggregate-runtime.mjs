/** Exercise row expressions and input in exported HTML, without a visible editor or system clipboard. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBlankProject, DocumentEngine, makeNode } from '../app/core/document.mjs';
import { exportHtml } from '../app/core/html-export.mjs';
import { electronExecutable } from '../app/platform-paths.mjs';

const script = fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(script), '..');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const item = { op: 'item', column: 'title' };
const equal = (...args) => ({ op: 'eq', args });

function sample() {
  const project = createBlankProject('行条件与合计');
  const nodes = project.pages[0].nodes;
  const button = (id, y, action) => makeNode('button', {
    id, x: 400, y, text: id, interactions: [{ event: 'click', actions: [action] }]
  });
  const label = (id, y, text) => makeNode('text', { id, x: 620, y, bindings: { text } });
  project.variables.push({ name: 'target', type: 'string', value: '0' });
  const set = value => ({ type: 'setVariable', name: 'target', value });
  const list = makeNode('repeater', { id: 'list', x: 20, y: 50 });
  list.repeater.templateIds = ['cell'];
  list.repeater.rows.forEach((row, i) => { row.values.title = String(i + 1); });
  const cell = makeNode('text', { id: 'cell', x: 20, y: 50, bindings: { text: item } });
  const rule = {
    op: 'anyRow', repeaterId: 'list',
    where: equal(item, { op: 'node', nodeId: 'source', property: 'text' })
  };
  nodes.push(list, cell, label('before', 50, rule), label('source', 100, { op: 'var', name: 'target' }),
    label('after', 150, rule), button('match', 50, set('1')), button('unmatch', 120, set('0')));
  const sum = { op: 'sumRows', repeaterId: 'list', column: 'title' };
  const update = (where, title) => ({ type: 'updateRows', repeaterId: 'list', where, values: { title } });
  nodes.push(button('fill', 190, update(null, sum)), button('conditional', 260, update(equal(sum, '3'), '9')));
  const edit = {
    type: 'updateRows', repeaterId: 'entry', where: equal({ op: 'row', property: 'id' }, { op: 'event', name: 'rowId' }),
    values: { title: { op: 'event', name: 'value' } }
  };
  const entry = makeNode('repeater', { id: 'entry', x: 20, y: 380, width: 950, height: 130 });
  entry.repeater.rows.forEach(row => { row.values.title = '100'; });
  entry.repeater.itemWidth = 920;
  const controls = [
    ['direct', [edit]],
    ['multi', [set('dirty'), edit]],
    ['delayed', [set('waiting'), { type: 'wait', ms: 150 }, edit, set('done')]],
    ['skipped', [edit], false]
  ];
  nodes.push(entry);
  for (const [index, [id, actions, condition = null]] of controls.entries()) {
    entry.repeater.templateIds.push(id);
    nodes.push(makeNode('input', {
      id, x: 30 + index * 220, y: 380, width: 190, height: 35, bindings: { value: item },
      interactions: [{ event: 'input', condition, actions }]
    }));
  }
  return new DocumentEngine(project).getSnapshot();
}

async function verify(win, dir) {
  const file = path.join(dir, 'rows.html');
  await writeFile(file, exportHtml(sample()));
  await win.loadFile(file);
  const js = code => win.webContents.executeJavaScript(code);
  const click = async selector => {
    const point = await js(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)}), r = el.getBoundingClientRect();
      const x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
      if (!el.contains(document.elementFromPoint(x, y))) throw new Error("Target obscured");
      return { x, y };
    })()`);
    for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) {
      win.webContents.sendInputEvent({ type, ...point, button: 'left', clickCount: 1 });
    }
    await pause(90);
  };
  const labels = () => js(`['before', 'source', 'after'].map(id => document.querySelector('[data-node-id=' + id + ']').textContent)`);
  assert.deepEqual(await labels(), ['false', '0', 'false']);
  await click('[data-node-id=match]');
  assert.deepEqual(await labels(), ['true', '1', 'true']);
  await click('[data-node-id=unmatch]');
  assert.deepEqual(await labels(), ['false', '0', 'false']);
  console.log('PASS anyRow.where depends on bound text in either layer order');
  const rows = () => js(`[...document.querySelectorAll('[data-node-id=cell]')].map(el => el.textContent)`);
  assert.deepEqual(await rows(), ['1', '2']);
  await click('[data-node-id=fill]');
  const filled = await rows();
  await click('#restart');
  await click('[data-node-id=conditional]');
  assert.deepEqual({ filled, conditional: await rows() }, { filled: ['3', '3'], conditional: ['9', '9'] });
  console.log('PASS updateRows evaluates all conditions and values against the same pre-action data');
  const startEdit = async id => {
    await click('#restart');
    await js('document.querySelector("[data-node-id=entry]").scrollTop = 48');
    await click(`[data-node-id=entry] .repeater-item:nth-child(2) [data-node-id=${id}] input`);
    await js('document.activeElement.setSelectionRange(1, 1)');
  };
  const readEdit = () => js(`[document.activeElement.value, document.activeElement.selectionStart]`);
  const type = keyCode => win.webContents.sendInputEvent({ type: 'char', keyCode });
  const state = {};
  for (const id of ['direct', 'multi', 'delayed']) {
    await startEdit(id);
    const scroll = () => js('document.querySelector("[data-node-id=entry]").scrollTop');
    const top = await scroll();
    assert(top > 0);
    type('a');
    await pause(60);
    if (id === 'delayed') assert.equal((await labels())[1], 'waiting');
    const first = await readEdit();
    type('b');
    await pause(id === 'delayed' ? 380 : 60);
    if (id === 'delayed') assert.equal((await labels())[1], 'done');
    state[id] = [first, await readEdit()];
    assert.equal(await scroll(), top);
  }
  const expected = [['1a00', 2], ['1ab00', 3]];
  assert.deepEqual(state, { direct: expected, multi: expected, delayed: expected });
  console.log('PASS scrolled input keeps letters and caret through multiple actions and queued waits');
  await startEdit('skipped');
  type('x');
  await pause(80);
  assert.equal((await readEdit())[0], '100');
  console.log('PASS an unmatched branch restores the bound value');
  // Exercise Chromium's native composition events without requiring an installed IME.
  const debuggerApi = win.webContents.debugger;
  debuggerApi.attach();
  try {
    for (const id of ['multi', 'skipped']) {
      await startEdit(id);
      await debuggerApi.sendCommand('Input.imeSetComposition', { text: 'zhong', selectionStart: 5, selectionEnd: 5 });
      await pause(80);
      assert.deepEqual(await readEdit(), ['1zhong00', 6], id + ' composing');
      await debuggerApi.sendCommand('Input.insertText', { text: '中' });
      await pause(80);
      assert.equal((await readEdit())[0], id === 'multi' ? '1中00' : '100', id + ' commit');
    }
  } finally {
    debuggerApi.detach();
  }
  console.log('PASS IME preedit survives refresh until the text is committed or rejected');
  assert(await js('document.querySelector("#runtime-status").hidden'));
}

if (!process.versions.electron) {
  const dir = await mkdtemp(path.join(tmpdir(), 'yuanda-rows-'));
  try {
    const env = { ...process.env, TMPDIR: dir };
    delete env.ELECTRON_RUN_AS_NODE;
    const result = spawnSync(electronExecutable(root), [script, dir], { cwd: root, env, stdio: 'inherit', timeout: 30000 });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
} else {
  const { app, BrowserWindow } = await import('electron');
  const dir = process.argv.at(-1);
  if (process.platform === 'darwin') app.setActivationPolicy('prohibited');
  app.setPath('userData', dir);
  void app.whenReady().then(async () => {
    const win = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: {
      offscreen: true, backgroundThrottling: false, sandbox: true, contextIsolation: true, nodeIntegration: false
    } });
    await verify(win, dir);
    app.exit();
  }).catch(error => { console.error(error); app.exit(1); });
}
