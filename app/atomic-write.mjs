import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdir, open, copyFile, rename, unlink } from 'node:fs/promises';

export async function atomicWrite(destination, content, backup = false) {
  await mkdir(path.dirname(destination), { recursive: true });
  const temporary = `${destination}.${randomUUID()}.tmp`;
  // Start cleanup only once this call owns the new temporary file.
  const handle = await open(temporary, 'wx');
  try {
    await handle.writeFile(content, 'utf8');
    await handle.sync();
    await handle.close();
    if (backup) {
      await copyFile(destination, `${destination}.bak`).catch(error => {
        if (error.code !== 'ENOENT') throw error;
      });
    }
    await rename(temporary, destination);
  } catch (error) {
    // A cleanup failure must not replace the reason the save failed.
    if (handle.fd !== -1) await handle.close().catch(() => {});
    await unlink(temporary).catch(() => {});
    throw error;
  }
}
