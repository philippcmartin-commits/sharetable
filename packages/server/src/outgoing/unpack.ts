import type { IncomingMessage } from 'node:http';
import { pipeline } from 'node:stream/promises';
import { constants, createBrotliDecompress, createGunzip, createInflate, createInflateRaw } from 'node:zlib';
import { OutgoingFailure } from './failure.ts';

type Bytes = AsyncIterable<Buffer>;
type Stage = (source: Bytes) => Bytes;
/** An answer that breaks off is still read as far as it goes, as browsers do. */
const ZLIB = { flush: constants.Z_SYNC_FLUSH, finishFlush: constants.Z_SYNC_FLUSH };
const BROTLI = { flush: constants.BROTLI_OPERATION_FLUSH, finishFlush: constants.BROTLI_OPERATION_FLUSH };
/** Packed more often than this is no answer but an attack. */
const MOST_LAYERS = 3;

function through(decoderFor: (first: Buffer) => NodeJS.ReadWriteStream): Stage {
  return async function* decoded(source) {
    const chunks = source[Symbol.asyncIterator]();
    const first = await chunks.next();
    if (first.done) return;
    const decoder = decoderFor(first.value);
    const feeding = pipeline(async function* all() {
      yield first.value;
      for (let next = await chunks.next(); !next.done; next = await chunks.next()) yield next.value;
    }, decoder);
    // What goes wrong there also ends the decoder with the same error, which is read below.
    feeding.catch(() => undefined);
    yield* decoder as unknown as Bytes;
  };
}
const gunzip = through(() => createGunzip(ZLIB));
const LAYERS: Record<string, Stage> = {
  gzip: gunzip, 'x-gzip': gunzip, br: through(() => createBrotliDecompress(BROTLI)),
  // Some servers leave out the two bytes in front that the standard asks for.
  deflate: through((first) => (((first[0] ?? 0) & 0x0f) === 8 ? createInflate(ZLIB) : createInflateRaw(ZLIB))),
};
/** Ends as soon as there are more bytes than allowed, so nobody holds or unpacks the rest. */
const atMost = (most: number): Stage => async function* counted(source) {
  let size = 0;
  for await (const chunk of source) {
    size += chunk.length;
    if (size > most) throw new OutgoingFailure(`The answer is larger than ${most / 1_000_000} MB, the most a script can load at once.`, 'tooLarge');
    yield chunk;
  }
};

/** The body as it was before it was packed for the way, piece by piece. `most` counts for what comes in and for what it becomes. */
export function unpacked(message: IncomingMessage, most: number): { content: Bytes; wasPacked: boolean } {
  const names = String(message.headers['content-encoding'] ?? '').toLowerCase().split(',').map((name) => name.trim()).filter((name) => name !== '' && name !== 'identity');
  if (names.length > MOST_LAYERS) throw new OutgoingFailure('The answer is packed in a way that is not possible.');
  // One we don't know: whoever asked gets the bytes as they came.
  const layers = names.every((name) => Object.hasOwn(LAYERS, name)) ? names.reverse().map((name) => LAYERS[name] as Stage) : [];
  let content: Bytes = atMost(most)(message);
  for (const layer of layers) content = atMost(most)(layer(content));
  return { content, wasPacked: layers.length > 0 };
}
export async function bodyOf(message: IncomingMessage, most: number, signal: AbortSignal): Promise<{ body: Buffer; wasPacked: boolean }> {
  const { content, wasPacked } = unpacked(message, most);
  const parts: Buffer[] = [];
  await pipeline(content, async (chunks: Bytes) => { for await (const chunk of chunks) parts.push(chunk); }, { signal });
  return { body: Buffer.concat(parts), wasPacked };
}
