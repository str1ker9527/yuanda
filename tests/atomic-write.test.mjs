import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { atomicWrite } from '../app/atomic-write.mjs';

async function fixture(t) {
  const dir = await mkdtemp(path.join(tmpdir(), 'yuanda-save-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  return {dir, file:path.join(dir, '项目.yuanda')};
}

test('备份失败返回原错误，不保留草稿临时文件，不碰旧工程或无关文件', async t => {
  const {dir, file} = await fixture(t);
  await writeFile(file, '原件');
  await writeFile(file + '.other.tmp', '另一份草稿');
  await mkdir(file + '.bak');
  const before = (await readdir(dir)).sort();
  await assert.rejects(atomicWrite(file, '未保存的内容', true), error =>
    ['EISDIR','EPERM','EACCES'].includes(error.code) && error.dest === file + '.bak');
  assert.equal(await readFile(file, 'utf8'), '原件');
  assert.equal(await readFile(file + '.other.tmp', 'utf8'), '另一份草稿');
  assert.deepEqual((await readdir(dir)).sort(), before);
});

test('写入或替换失败清理自己的临时文件，重试仍能备份上次内容', async t => {
  const {dir, file} = await fixture(t);
  await assert.rejects(atomicWrite(file, {}), {code:'ERR_INVALID_ARG_TYPE'});
  assert.deepEqual(await readdir(dir), []);
  const folder = path.join(dir, 'folder');
  await mkdir(folder);
  await assert.rejects(atomicWrite(folder, '草稿'), error => ['ENOTDIR','EISDIR','EPERM','EACCES'].includes(error.code));
  assert.deepEqual(await readdir(dir), ['folder']);
  await atomicWrite(file, '首次', true);
  await atomicWrite(file, '再次', true);
  assert.equal(await readFile(file + '.bak', 'utf8'), '首次');
  assert.equal(await readFile(file, 'utf8'), '再次');
  assert.deepEqual((await readdir(dir)).sort(), ['folder','项目.yuanda','项目.yuanda.bak']);
});
