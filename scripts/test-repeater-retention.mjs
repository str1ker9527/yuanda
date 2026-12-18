/** Cross-page row retention through production offline HTML and trusted pointer input. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createBlankProject, DocumentEngine, makeNode } from '../app/core/document.mjs';
import { exportHtml } from '../app/core/html-export.mjs';
import { electronExecutable } from '../app/platform-paths.mjs';

const script = fileURLToPath(import.meta.url), root = path.resolve(path.dirname(script), '..');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

function sample() {
  const project = createBlankProject('切换页面保留数据');
  const [first] = project.pages;
  first.id = 'entry';
  const second = { ...structuredClone(first), id: 'review', name: '复核' };
  project.pages.push(second);
  function button(id, y, actions) {
    return makeNode('button', { id, x: 520, y, text: id, interactions: [{ event: 'click', actions }] });
  }
  const updates = [];
  for (const [id, y, retain] of [['kept', 30, true], ['ordinary', 260, false]]) {
    const list = makeNode('repeater', { id, x: 20, y, width: 400, height: 200 });
    const label = makeNode('text', { id: id + '-value', x: 20, y, bindings: { text: { op: 'item', column: 'title' } } });
    list.repeater.templateIds = [label.id];
    list.repeater.rows[0].values.title = '100';
    list.repeater.rows[1].values.title = '80';
    if (retain) {
      list.repeater.retainRowsOnNavigate = true;
      list.repeater.markedRowIds = [list.repeater.rows[0].id];
    }
    first.nodes.push(list, label);
    updates.push({ type: 'updateRows', repeaterId: id, where: { op: 'eq', args: [{ op: 'item', column: 'title' }, '100'] }, values: { title: '104' } });
  }
  first.nodes.push(button('change', 80, updates), button('next', 160, [{ type: 'navigate', pageId: second.id }]));
  first.nodes.push(button('replace', 230, [
    { type: 'deleteRows', repeaterId: 'kept', where: { op: 'eq', args: [{ op: 'item', column: 'title' }, '104'] } },
    { type: 'addRows', repeaterId: 'kept', rows: [{ values: { title: '101' } }] }
  ]));
  first.nodes.push(makeNode('text', { id: 'marks', x: 520, y: 300,
    bindings: { text: { op: 'repeater', repeaterId: 'kept', property: 'markedCount' } } }));
  const outer = makeNode('repeater', { id: 'outer', x: 700, y: 30, width: 455, height: 300 });
  const inner = makeNode('repeater', { id: 'inner', x: 700, y: 30, width: 200, height: 116 });
  const nestedValue = makeNode('text', { id: 'nested-value', x: 702, y: 30, width: 186,
    bindings: { text: { op: 'item', column: 'title' } } });
  const nestedChange = button('nested-change', 30, [
    { type: 'updateRows', repeaterId: 'inner', where: null, values: { title: 'edited' } }
  ]);
  nestedChange.x = 920;
  Object.assign(outer.repeater, { templateIds: [inner.id, nestedChange.id], itemWidth: 430, itemHeight: 126 });
  Object.assign(inner.repeater, { templateIds: [nestedValue.id], itemWidth: 190, itemHeight: 44, retainRowsOnNavigate: true });
  inner.repeater.rows.forEach(row => { row.values.title = 'old'; });
  first.nodes.push(outer, inner, nestedChange, nestedValue);
  second.nodes.push(button('back', 80, [{ type: 'navigate', pageId: first.id }]));
  return new DocumentEngine(project).getSnapshot();
}

if (!process.versions.electron) {
  const parent = path.join(root, '.local/repeater-retention');
  await mkdir(parent, { recursive: true });
  const dir = await mkdtemp(path.join(parent, 'run-'));
  const env = { ...process.env, TMPDIR: dir };
  delete env.ELECTRON_RUN_AS_NODE;
  const result = spawnSync(electronExecutable(root), [script, dir], { cwd: root, env, stdio: 'inherit', timeout: 30000 });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} else {
  const { app, BrowserWindow } = await import('electron');
  const dir = process.argv.at(-1);
  if (process.platform === 'darwin') app.setActivationPolicy('prohibited');
  app.setPath('userData', dir);
  void app.whenReady().then(async () => {
    const file = path.join(dir, 'demo.html');
    await writeFile(file, exportHtml(sample()));
    const win = new BrowserWindow({ show: false, width: 1280, height: 900, webPreferences: {
      offscreen: true, backgroundThrottling: false, sandbox: true, contextIsolation: true, nodeIntegration: false
    } });
    await win.loadFile(file);
    const js = source => win.webContents.executeJavaScript(source);
    const selector = id => id === 'restart' ? '#restart' : '[data-node-id="' + id + '"]';
    async function click(id) {
      const point = await js(`(() => {
        const el = document.querySelector('${selector(id)}');
        const r = el.getBoundingClientRect(), x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
        if (!el.contains(document.elementFromPoint(x, y))) throw new Error("Target obscured");
        return { x, y };
      })()`);
      for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) win.webContents.sendInputEvent({ type, ...point, button: 'left', clickCount: 1 });
      await pause(90);
    }
    const read = id => js(`[...document.querySelectorAll('${selector(id + '-value')}')].map(el => el.textContent)`);
    async function checkRows(expectedKept, expectedOrdinary) {
      const kept = await read('kept'), ordinary = await read('ordinary');
      console.log({ kept, ordinary });
      assert.deepEqual(ordinary, [expectedOrdinary, '80']);
      assert.deepEqual(kept, [expectedKept, '80']);
      assert(await js('document.querySelector("#runtime-status").hidden'));
    }
    await checkRows('100', '100');
    await click('change'); await checkRows('104', '104');
    await click('next'); await click('back'); await checkRows('104', '100');
    await click('restart'); await checkRows('100', '100');
    await click('next'); await click('back'); await checkRows('100', '100');
    await click('change'); await click('replace'); await click('nested-change');
    const ids = () => js('[...document.querySelectorAll("[data-node-id=kept] .repeater-item")].map(el => el.dataset.rowId)');
    const replaced = await ids();
    assert.deepEqual(await read('kept'), ['80', '101']);
    assert.deepEqual(await read('nested'), ['edited', 'edited', 'old', 'old']);
    await click('next'); await click('back');
    assert.deepEqual(await read('kept'), ['80', '101']);
    assert.deepEqual(await ids(), replaced);
    assert.equal(await js('document.querySelector("[data-node-id=marks]").textContent'), '0');
    assert.deepEqual(await read('nested'), ['edited', 'edited', 'old', 'old']);
    await click('next'); await click('restart'); await click('back');
    await checkRows('100', '100');
    assert.deepEqual(await read('nested'), ['old', 'old', 'old', 'old']);
    assert.equal(await js('document.querySelector("[data-node-id=marks]").textContent'), '1');
    console.log('PASS cross-page retention, legacy reset, row replacement, stable IDs, marks, nested scopes, restart');
    app.exit();
  }).catch(error => { console.error(error); app.exit(1); });
}
