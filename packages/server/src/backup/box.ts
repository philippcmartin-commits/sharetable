import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { PIECE, readPieces } from './pieces.ts';

/*
 * An encrypted file: a head with the key of this file, closed with the key of its set, then pieces of 1 MB. The nonce of a piece is its number and whether it is
 * the last one, so pieces can't change places and nothing can be cut off. A nonce comes only once per key, because every file has a key of its own.
 */
const MARK = Buffer.from('STBOX1\r\n');
const [NONCE, KEY, TAG] = [12, 32, 16];
const HEAD = MARK.length + NONCE + KEY + TAG;
const CIPHER = 'aes-256-gcm';
/** What a box adds to a file of this size. */
export const boxedSize = (size: number): number => HEAD + size + Math.max(1, Math.ceil(size / PIECE)) * TAG;

/** It doesn't open: another key, another file, or something in it has changed. */
class DamagedBox extends Error { constructor() { super('This encrypted file does not open'); } }
/** `purpose`: what the file is, for example its name. A file under another name doesn't open. */
interface BoxKey { setKey: Buffer; purpose: string }

export const newFileKey = (): Buffer => randomBytes(KEY);

function nonceOf(number: number, isLast: boolean): Buffer {
  const nonce = Buffer.alloc(NONCE);
  nonce.writeUInt32BE(number, 7);
  nonce[11] = isLast ? 1 : 0;
  return nonce;
}
function closed(key: Buffer, nonce: Buffer, content: Buffer, about: Buffer = Buffer.alloc(0)): Buffer {
  const cipher = createCipheriv(CIPHER, key, nonce, { authTagLength: TAG });
  cipher.setAAD(about);
  return Buffer.concat([cipher.update(content), cipher.final(), cipher.getAuthTag()]);
}
function opened(key: Buffer, nonce: Buffer, stored: Buffer, about: Buffer = Buffer.alloc(0)): Buffer {
  if (stored.length < TAG) throw new DamagedBox();
  try {
    const decipher = createDecipheriv(CIPHER, key, nonce, { authTagLength: TAG });
    decipher.setAAD(about);
    decipher.setAuthTag(stored.subarray(stored.length - TAG));
    return Buffer.concat([decipher.update(stored.subarray(0, stored.length - TAG)), decipher.final()]);
  } catch { throw new DamagedBox(); }
}
const about = (purpose: string): Buffer => Buffer.concat([MARK, Buffer.from(purpose)]);

/**
 * The same content with the same keys gives the same bytes: the nonce of the head comes from the key of the file, which is random. So a file that went bad
 * can be made again exactly as the lists of older copies expect it.
 */
export function* box(pieces: Iterable<Buffer>, { setKey, purpose }: BoxKey, fileKey: Buffer): Generator<Buffer> {
  const nonce = createHmac('sha256', setKey).update('head').update(fileKey).digest().subarray(0, NONCE);
  yield Buffer.concat([MARK, nonce, closed(setKey, nonce, fileKey, about(purpose))]);
  let number = 0;
  let waiting: Buffer | null = null;
  for (const piece of inFullPieces(pieces)) {
    if (waiting) yield closed(fileKey, nonceOf(number++, false), waiting);
    waiting = piece;
  }
  yield closed(fileKey, nonceOf(number, true), waiting ?? Buffer.alloc(0));
}
/** Whatever size they come in. */
function* inFullPieces(pieces: Iterable<Buffer>): Generator<Buffer> {
  let rest: Buffer = Buffer.alloc(0);
  for (const piece of pieces) {
    rest = rest.length === 0 ? piece : Buffer.concat([rest, piece]);
    while (rest.length >= PIECE) { yield rest.subarray(0, PIECE); rest = rest.subarray(PIECE); }
  }
  if (rest.length > 0) yield rest;
}

/** The key of one file. Throws `DamagedBox`. */
export function fileKeyIn(path: string, { setKey, purpose }: BoxKey): Buffer {
  const [head] = readPieces(path, HEAD);
  if (head?.length !== HEAD || !head.subarray(0, MARK.length).equals(MARK)) throw new DamagedBox();
  const nonce = head.subarray(MARK.length, MARK.length + NONCE);
  return opened(setKey, nonce, head.subarray(MARK.length + NONCE), about(purpose));
}
/**
 * The content of a file with the key it has, one piece after the other. Each has been checked when it comes out, but that nothing is missing at the end shows
 * only with the last one: whoever writes it somewhere must not count it before.
 */
export function* unbox(stored: Iterable<Buffer>, fileKey: Buffer): Generator<Buffer> {
  let rest: Buffer = Buffer.alloc(0);
  let hasHead = false;
  let number = 0;
  for (const part of stored) {
    rest = Buffer.concat([rest, part]);
    if (!hasHead) {
      if (rest.length < HEAD) continue;
      if (!rest.subarray(0, MARK.length).equals(MARK)) throw new DamagedBox();
      rest = rest.subarray(HEAD);
      hasHead = true;
    }
    // One more byte says that this piece isn't the last one.
    while (rest.length > PIECE + TAG) { yield opened(fileKey, nonceOf(number++, false), rest.subarray(0, PIECE + TAG)); rest = rest.subarray(PIECE + TAG); }
  }
  if (!hasHead) throw new DamagedBox();
  yield opened(fileKey, nonceOf(number, true), rest);
}
