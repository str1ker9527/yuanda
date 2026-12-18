import {constants} from 'node:fs';
import {copyFile,lstat,readFile,writeFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import path from 'node:path';
import {DocumentEngine,validateProject} from './core/document.mjs';

export const digest = project=>createHash('sha256').update(JSON.stringify(project)).digest('hex');

// The last saved digest is distinct from the working copy when a draft is dirty.
// Older files can legitimately differ only by defaults added while opening them.
async function diskMatches(file,expected) {
  if (!expected || !path.isAbsolute(file) || path.extname(file).toLowerCase()!=='.yuanda') return false;
  const info=await lstat(file).catch(()=>null);
  if (!info || info.size>40*1024*1024) return false;
  if (!info.isFile()) throw Object.assign(Error('原工程位置不是普通文件，请另存为其他文件。'),{code:'FILE_UNAVAILABLE'});
  try {
    const raw=JSON.parse(await readFile(file,'utf8'));
    return digest(raw)===expected || digest(new DocumentEngine(raw).getSnapshot())===expected;
  } catch { return false; }
}

// Never let the first edit, a clean quit or an explicit discard destroy the only
// copy of an unreadable or newer-format recovery file.
export async function restoreSession(file,engine) {
  const dir=path.dirname(file);
  const state={fresh:false,writable:true,filePath:null,savedDigest:digest(engine.getSnapshot())};
  let regular=false;
  try {
    regular=(await lstat(file)).isFile();
    if (!regular) throw Error('恢复路径不是普通文件');
    const recovery=JSON.parse(await readFile(file,'utf8'));
    validateProject(recovery.project);
    engine.replace(recovery.project);
    state.filePath=typeof recovery.filePath==='string' ? recovery.filePath : null;
    state.savedDigest=typeof recovery.savedDigest==='string' ? recovery.savedDigest : '';
    const clean=state.savedDigest===digest(recovery.project);
    if (state.filePath && !await diskMatches(state.filePath,state.savedDigest).catch(()=>false)) {
      state.conflictPath=state.filePath;
      state.filePath=null;
      state.savedDigest='';
      state.notice='原工程已更改、移动或无法读取。已恢复上次工作内容，请另存到新位置，以免覆盖原件。';
    } else if (clean) state.savedDigest=digest(engine.getSnapshot());
  } catch (error) {
    if (!regular && error.code==='ENOENT') return {...state,fresh:true};
    state.writable=false;
    if (regular) {
      const backup=path.join(dir,'recovery-unreadable-'+randomUUID()+'.json');
      try {
        await copyFile(file,backup,constants.COPYFILE_EXCL);
        state.backup=backup;
        state.writable=true;
      } catch { /* Preserve the original path, including on discard. */ }
    }
    state.notice=state.writable
      ? '上次的恢复记录未能打开。原始内容已留存于 '+state.backup+'。可尝试打开之前保存的工程。'
      : '上次的恢复记录未能读取或备份，已保留原位置。本次暂停自动恢复，请主动保存工程。';
    await writeFile(path.join(dir,'recovery-error.txt'),state.notice+'\n'+error.message+'\n').catch(()=>{});
  }
  return state;
}

// Save As can point back to the original, including via a case-insensitive alias.
export async function checkDestination(target,current,savedDigest,conflictPath=null) {
  const prior=current||conflictPath;
  if (!prior) return;
  if (path.relative(prior,target)!=='') {
    const [a,b]=await Promise.all([prior,target].map(name=>lstat(name).catch(()=>null)));
    if (!a || !b || a.dev!==b.dev || a.ino!==b.ino) return;
  }
  if (current && await diskMatches(current,savedDigest)) return;
  throw Object.assign(Error('原工程已更改、移动或无法读取。当前修改仍在窗口中，请另存为其他文件。'),{code:'FILE_CONFLICT'});
}
