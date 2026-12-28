import { closeSync, fstatSync, fsyncSync, ftruncateSync, lstatSync, openSync, readSync, rmSync, writeSync } from 'node:fs';
import { createHash } from 'node:crypto';

/** Never more than this of a file is in memory at once. */
export const PIECE = 1024 * 1024;
export interface Sum { size: number; sha256: string }
/** Called for every piece. It can throw, which ends the work. */
export type OnBytes = (count: number) => void;

/** The content of a file. Every piece but the last one has the full size, an empty file has none. Links are refused, whatever they lead to. */
export function* readPieces(path: string, size = PIECE): Generator<Buffer> {
  if (!lstatSync(path).isFile()) throw new Error('Not a file');
  const handle = openSync(path, 'r');
  try {
    if (!fstatSync(handle).isFile()) throw new Error('Not a file');
    for (;;) {
      const piece = Buffer.allocUnsafe(size);
      let filled = 0;
      while (filled < size) {
        const count = readSync(handle, piece, filled, size - filled, null);
        if (count === 0) break;
        filled += count;
      }
      if (filled > 0) yield piece.subarray(0, filled);
      if (filled < size) return;
    }
  } finally { closeSync(handle); }
}

/** Makes a file that wasn't there, and answers for what is in it. It is on the disk when this returns. Nothing is left of it after an error. */
export function writePieces(path: string, pieces: Iterable<Buffer>, onBytes: OnBytes = () => {}): Sum {
  const hash = createHash('sha256');
  let size = 0;
  const handle = openSync(path, 'wx', 0o600);
  try {
    try {
      for (const piece of pieces) {
        for (let done = 0; done < piece.length;) done += writeSync(handle, piece, done);
        hash.update(piece);
        size += piece.length;
        onBytes(piece.length);
      }
      fsyncSync(handle);
    } catch (error) {
      // Even if it can't be removed right away, because a virus scanner holds it, it takes no space.
      try { ftruncateSync(handle); } catch { /* The disk may be gone. */ }
      throw error;
    } finally { closeSync(handle); }
  } catch (error) {
    try { rmSync(path, { force: true }); } catch { /* The next round removes it. */ }
    throw error;
  }
  return { size, sha256: hash.digest('hex') };
}

/** Lets pieces through and adds them up. */
export function summing(pieces: Iterable<Buffer>, onBytes: OnBytes = () => {}): { pieces: Iterable<Buffer>; sum(): Sum } {
  const hash = createHash('sha256');
  let size = 0;
  function* through(): Generator<Buffer> { for (const piece of pieces) { hash.update(piece); size += piece.length; onBytes(piece.length); yield piece; } }
  return { pieces: through(), sum: () => ({ size, sha256: hash.copy().digest('hex') }) };
}
export function drain(pieces: Iterable<Buffer>): void { for (const _ of pieces); }
export const sameSum = (a: Sum, b: Sum): boolean => a.size === b.size && a.sha256 === b.sha256;
