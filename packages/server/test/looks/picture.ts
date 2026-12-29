import { crc32, deflateSync } from 'node:zlib';

function part(kind: string, content: Buffer): Buffer {
  const named = Buffer.concat([Buffer.from(kind, 'latin1'), content]);
  const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(content.length);
  sum.writeUInt32BE(crc32(named));
  return Buffer.concat([length, named, sum]);
}
/** A real PNG in one colour. `says`: another size in its head than it has. */
export function png(width = 2, height = 2, [red = 0, green = 0, blue = 0]: readonly number[] = [20, 120, 90], says = { width, height }): Buffer<ArrayBuffer> {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(says.width, 0);
  head.writeUInt32BE(says.height, 4);
  head.set([8, 2], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: width }, () => Buffer.from([red, green, blue])))]);
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), part('IHDR', head), part('IDAT', deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))), part('IEND', Buffer.alloc(0))]);
}
export const sentPicture = (content: Uint8Array<ArrayBuffer> = png(), name = 'logo.png'): FormData => { const form = new FormData(); form.append('file', new Blob([content]), name); return form; };
