import { NamedError } from '../world/boundary.ts';

/** V8 has both, the types don't know them yet. */
type Bytes = Uint8Array<ArrayBuffer>;
export const toBase64 = (bytes: Uint8Array): string => (bytes as unknown as { toBase64(): string }).toBase64();
export const fromBase64 = (text: string): Bytes => (Uint8Array as unknown as { fromBase64(text: string): Bytes }).fromBase64(text);

const wrong = (message: string): never => { throw new NamedError('InvalidCharacterError', message); };
export function atob(text: unknown): string {
  try {
    const bytes = fromBase64(String(text));
    let out = '';
    for (let at = 0; at < bytes.length; at += 8192) out += String.fromCharCode(...bytes.subarray(at, at + 8192));
    return out;
  } catch { return wrong('atob: this text is not Base64'); }
}
export function btoa(text: unknown): string {
  const letters = String(text);
  const bytes = new Uint8Array(letters.length);
  for (let at = 0; at < letters.length; at += 1) {
    const code = letters.charCodeAt(at);
    if (code > 255) wrong('btoa takes only characters up to 255. Encode the text with TextEncoder first.');
    bytes[at] = code;
  }
  return toBase64(bytes);
}
