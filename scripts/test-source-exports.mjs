/** Compare the shipped demos with this checkout's exporter. No browser or Electron needed.
 * Usage: node scripts/test-source-exports.mjs [source-directory]
 * A supplied directory is read as data. Never import scripts from a staging area. */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exportHtml } from '../app/core/html-export.mjs';
import { auditGeneratedProject } from './inspect-generated-rp.mjs';

const root = process.argv[2] ? path.resolve(process.argv[2]) : fileURLToPath(new URL('../', import.meta.url));
const read = name => readFile(path.join(root, name));
const json = async name => JSON.parse(await read(name));
const demos = [
  '原搭体验-0.2', '页面目录体验', '图片编辑体验', '面板交互体验',
  '样式与排版体验', '共享样式与格式刷体验', '层级与分页体验', '自适应与母版体验', '周末放映室'
];
const failed = [];
for (const demo of demos) {
  const filename = 'exports/' + demo + '.html';
  try {
    const expected = exportHtml(await json('samples/yuanda/' + demo + '.yuanda'));
    if (!(await read(filename)).equals(Buffer.from(expected))) failed.push(filename);
  } catch {
    failed.push(filename);
  }
}
const sample = 'samples/rp-agent-demo-20261015-v2/原搭-图片与跳转演示';
try {
  const audit = auditGeneratedProject(await read(sample + '.rp'), await json(sample + '.yuanda'));
  if (!audit.passed) failed.push(sample + '.rp');
} catch {
  failed.push(sample + '.rp');
}
console.log(JSON.stringify({ok: !failed.length, htmlChecks: demos.length, rpChecks: 1, failed}, null, 2));
if (failed.length) process.exitCode = 1;
