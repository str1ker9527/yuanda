import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,readFile,writeFile,readdir} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createBlankProject,DocumentEngine} from '../app/core/document.mjs';

async function scratch(t) {
  const dir=await mkdtemp(path.join(os.tmpdir(),'yuanda-recovery-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=path.join(dir,'recovery.json'), target=path.join(dir,'原型.yuanda');
  const project=createBlankProject('打开中的工程');
  const save=payload=>writeFile(file,JSON.stringify(payload));
  const savedDigest=createHash('sha256').update(JSON.stringify(project)).digest('hex');
  const engine = new DocumentEngine();
  return {dir,file,target,project,save,savedDigest,engine};
}

test('缺少恢复文件才算首次。损坏、未知格式先独占保留原始字节，不能覆盖已有备份',async t=>{
  const {dir,file,engine}=await scratch(t);
  const {restoreSession}=await import('../app/project-recovery.mjs');
  assert.equal((await restoreSession(file,engine)).fresh,true);
  const before=engine.getSnapshot();
  const archived=[];
  for(const data of ['{"broken":','{"project":{"version":500}}']) {
    await writeFile(file,data);
    const state=await restoreSession(file,engine);
    assert.equal(state.fresh,false);
    assert.equal(state.writable,true);
    assert.ok(state.notice.includes('恢复'));
    assert.deepEqual(engine.getSnapshot(),before);
    assert.equal(await readFile(file,'utf8'),data);
    archived.push([state.backup,data]);
  }
  assert.notEqual(archived[0][0],archived[1][0]);
  for (const [backup,data] of archived) {
    assert.equal(path.dirname(backup),dir);
    assert.equal(await readFile(backup,'utf8'),data);
  }
});

test('异常恢复路径无法保全时，禁用本次自动覆盖与删除',async t=>{
  const {file,engine}=await scratch(t);
  const {restoreSession}=await import('../app/project-recovery.mjs');
  await mkdir(file);
  await writeFile(path.join(file,'sentinel'),'keep');
  const result=await restoreSession(file,engine);
  assert.equal(result.writable,false);
  assert.equal(result.fresh,false);
  assert.match(result.notice,/另存|保存/);
  assert.deepEqual(await readdir(file),['sentinel']);
});

test('恢复时核对原件，未保存草稿与干净工程均不回写被替换、缺失或不可解析的路径',async t=>{
  const {file,target,project,save,savedDigest,engine}=await scratch(t);
  const {restoreSession}=await import('../app/project-recovery.mjs');
  const draft={...project,name:'有修改的本地工作副本'};
  for(const local of [draft,project]) {
    await save({project:local,savedDigest,filePath:target});
    for (const external of [null,'bad',JSON.stringify({...project,name:'从另一台电脑同步'})]) {
      if(external) await writeFile(target,external);
      else await rm(target,{force:true});
      const state=await restoreSession(file,engine);
      assert.equal(state.filePath,null);
      assert.equal(state.savedDigest,'');
      assert.equal(state.conflictPath,target);
      assert.match(state.notice,/另存/);
      assert.deepEqual(engine.getSnapshot(),local);
      if(external) assert.equal(await readFile(target,'utf8'),external);
    }
  }
});

test('旧版原件补默认字段后保持干净，合法脏草稿仍绑定原文件',async t=>{
  const {file,target,project,save,engine}=await scratch(t);
  const {restoreSession,digest}=await import('../app/project-recovery.mjs');
  const legacy=structuredClone(project);
  delete legacy.globalGuides;
  await writeFile(target,JSON.stringify(legacy,null,2));
  await save({project:legacy,savedDigest:digest(legacy),filePath:target});
  const clean=await restoreSession(file,engine);
  assert.equal(clean.filePath,target);
  assert.equal(clean.savedDigest,digest(engine.getSnapshot()));
  const draft={...engine.getSnapshot(),name:'最后的修改'};
  await save({project:draft,savedDigest:clean.savedDigest,filePath:target});
  const dirty=await restoreSession(file,engine);
  assert.equal(dirty.filePath,target);
  assert.notEqual(dirty.savedDigest,digest(engine.getSnapshot()));
  assert.deepEqual(engine.getSnapshot(),draft);
});

test('直接保存和另存到同一位置必须与上次打开内容匹配，改存新路径不受影响',async t=>{
  const {target,project,dir,savedDigest}=await scratch(t);
  const {checkDestination}=await import('../app/project-recovery.mjs');
  await writeFile(target,JSON.stringify(project,null,2));
  await checkDestination(target,target,savedDigest);
  const newer=JSON.stringify({...project,name:'外部修改'});
  await writeFile(target,newer);
  for(const same of [target,path.join(dir,'.',path.basename(target))]) {
    await assert.rejects(checkDestination(same,target,savedDigest),{code:'FILE_CONFLICT'});
    await assert.rejects(checkDestination(same,null,'',target),{code:'FILE_CONFLICT'});
  }
  await checkDestination(path.join(dir,'副本.yuanda'),target,savedDigest);
  assert.equal(await readFile(target,'utf8'),newer);
  await rm(target);
  await mkdir(target);
  await assert.rejects(checkDestination(target,target,savedDigest),{code:'FILE_UNAVAILABLE'});
  await rm(target,{recursive:true});
  await assert.rejects(checkDestination(target,target,savedDigest),{code:'FILE_CONFLICT'});
});
