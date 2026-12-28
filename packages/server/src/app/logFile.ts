import { appendFileSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const MAX_BYTES = 10 * 1024 * 1024;
const OLD_FILES = 4;
const EVERY_MS = 1000;

interface Log { /** Never hand it a request body, a cell value or a secret. */ write(entry: Record<string, unknown>): void; close(): void }

/**
 * One JSON object per line in `server.log`. A full file becomes `server.1.log` and so on, and the oldest one goes.
 * Lines are written once a second, so that a request never waits for the disk. A full disk must not stop the server.
 */
export function openLog(folder: string, maxBytes = MAX_BYTES): Log {
  const name = (index: number): string => join(folder, index === 0 ? 'server.log' : `server.${index}.log`);
  mkdirSync(folder, { recursive: true });
  let waiting = '';
  let size = statSync(name(0), { throwIfNoEntry: false })?.size ?? 0;
  const flush = (): void => {
    if (waiting === '') return;
    const text = waiting;
    waiting = '';
    try {
      if (size > 0 && size + Buffer.byteLength(text) > maxBytes) { moveOn(name); size = 0; }
      appendFileSync(name(0), text);
      size += Buffer.byteLength(text);
    } catch (error) { console.error('The log could not be written:', (error as Error).message); }
  };
  const timer = setInterval(flush, EVERY_MS);
  timer.unref();
  return {
    write(entry) { waiting += `${JSON.stringify(entry)}\n`; if (waiting.length > maxBytes / 10) flush(); },
    close() { clearInterval(timer); flush(); },
  };
}
function moveOn(name: (index: number) => string): void {
  rmSync(name(OLD_FILES), { force: true });
  for (let index = OLD_FILES - 1; index >= 0; index--) {
    if (statSync(name(index), { throwIfNoEntry: false })) renameSync(name(index), name(index + 1));
  }
}
