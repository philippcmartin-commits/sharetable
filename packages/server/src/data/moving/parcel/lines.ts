import { StringDecoder } from 'node:string_decoder';

/** Lines and characters handed on together, so that not every single line costs a turn and long ones don't pile up. */
const [TOGETHER, CHARACTERS] = [500, 2_000_000];

/** Cuts text into lines. One that is longer than `most` bytes becomes null and is never kept in memory as a whole. */
export async function* linesOf(content: AsyncIterable<Uint8Array>, most: number): AsyncGenerator<(string | null)[]> {
  const decoder = new StringDecoder('utf8');
  let open = '';
  let isTooLong = false;
  let ready: (string | null)[] = [];
  let characters = 0;
  const add = (end: string): void => {
    if (isTooLong || open.length + end.length > most) ready.push(null);
    else { const line = open + end; if (line.trim() !== '') { ready.push(line); characters += line.length; } }
    open = '';
    isTooLong = false;
  };
  for await (const part of content) {
    const text = decoder.write(Buffer.from(part.buffer, part.byteOffset, part.byteLength));
    let start = 0;
    for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', start)) {
      add(text.slice(start, at));
      start = at + 1;
      if (ready.length >= TOGETHER || characters >= CHARACTERS) { yield ready; ready = []; characters = 0; }
    }
    if (isTooLong) continue;
    open += text.slice(start);
    if (open.length > most) { open = ''; isTooLong = true; }
  }
  if (open !== '' || isTooLong) add(decoder.end());
  if (ready.length > 0) yield ready;
}
