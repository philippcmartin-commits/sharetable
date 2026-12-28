import { bytesOf } from '../world/kinds.ts';

export function encodeUtf8(text: string): Uint8Array<ArrayBuffer> {
  // Three bytes for one unit is the most; a pair of units has four.
  const out = new Uint8Array(text.length * 3);
  let to = 0;
  for (let at = 0; at < text.length; at += 1) {
    let code = text.charCodeAt(at);
    if (code < 0x80) { out[to] = code; to += 1; continue; }
    if (code >= 0xD800 && code <= 0xDFFF) {
      const next = text.charCodeAt(at + 1);
      if (code < 0xDC00 && next >= 0xDC00 && next <= 0xDFFF) { code = 0x10000 + ((code - 0xD800) << 10) + (next - 0xDC00); at += 1; } else code = 0xFFFD;
    }
    if (code < 0x800) { out[to] = 0xC0 | (code >> 6); to += 1; } else {
      if (code < 0x10000) { out[to] = 0xE0 | (code >> 12); to += 1; } else {
        out[to] = 0xF0 | (code >> 18);
        out[to + 1] = 0x80 | ((code >> 12) & 63);
        to += 2;
      }
      out[to] = 0x80 | ((code >> 6) & 63);
      to += 1;
    }
    out[to] = 0x80 | (code & 63);
    to += 1;
  }
  return out.slice(0, to);
}

/** Bytes that are no UTF-8 become U+FFFD, one for each broken start, as browsers do it. null instead, if `strict`. */
export function decodeUtf8(bytes: Uint8Array, strict = false): string | null {
  const units: number[] = [];
  let out = '';
  let at = 0;
  while (at < bytes.length) {
    if (units.length > 8000) { out += String.fromCharCode(...units); units.length = 0; }
    const first = bytes[at] ?? 0;
    at += 1;
    if (first < 0x80) { units.push(first); continue; }
    const more = first >= 0xC2 && first <= 0xDF ? 1 : first >= 0xE0 && first <= 0xEF ? 2 : first >= 0xF0 && first <= 0xF4 ? 3 : 0;
    let code = more === 1 ? first & 31 : more === 2 ? first & 15 : first & 7;
    let taken = 0;
    // The second byte has narrower limits where the number would be too small, too big or half a pair.
    let [low, high] = [first === 0xE0 ? 0xA0 : first === 0xF0 ? 0x90 : 0x80, first === 0xED ? 0x9F : first === 0xF4 ? 0x8F : 0xBF];
    for (; taken < more; taken += 1) {
      const next = bytes[at] ?? 0;
      if (next < low || next > high) break;
      code = (code << 6) | (next & 63);
      [low, high] = [0x80, 0xBF];
      at += 1;
    }
    if (more === 0 || taken < more) {
      if (strict) return null;
      units.push(0xFFFD);
    } else if (code < 0x10000) units.push(code);
    else units.push(0xD800 + ((code - 0x10000) >> 10), 0xDC00 + ((code - 0x10000) & 1023));
  }
  return out + String.fromCharCode(...units);
}
/** Without the mark that some programs put at the start of a text. */
export const withoutMark = (text: string): string => (text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text);

export class TextEncoder {
  get encoding(): string { return 'utf-8'; }
  encode(text: unknown = ''): Uint8Array { return encodeUtf8(String(text)); }
}
export class TextDecoder {
  readonly #strict: boolean;
  readonly #keepsMark: boolean;
  constructor(label: unknown = 'utf-8', options?: { fatal?: unknown; ignoreBOM?: unknown }) {
    if (!/^\s*utf-?8\s*$/i.test(String(label))) throw new RangeError('TextDecoder knows only UTF-8 here');
    this.#strict = Boolean(options?.fatal);
    this.#keepsMark = Boolean(options?.ignoreBOM);
  }
  get encoding(): string { return 'utf-8'; }
  get fatal(): boolean { return this.#strict; }
  get ignoreBOM(): boolean { return this.#keepsMark; }
  decode(input?: unknown, options?: { stream?: unknown }): string {
    if (options?.stream) throw new TypeError('TextDecoder can\'t decode in parts here. Put the bytes together first.');
    if (input === undefined) return '';
    const bytes = bytesOf(input);
    if (!bytes) throw new TypeError('TextDecoder.decode needs an ArrayBuffer or a typed array');
    const text = decodeUtf8(bytes, this.#strict);
    if (text === null) throw new TypeError('These bytes are not UTF-8');
    return this.#keepsMark ? text : withoutMark(text);
  }
}
