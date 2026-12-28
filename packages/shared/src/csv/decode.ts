import { phraseCount, spoken, t } from '../language/speech.ts';
import type { Said } from '../language/speech.ts';
export const ENCODINGS = ['utf8', 'utf16le', 'utf16be', 'windows1252'] as const;
export type Encoding = (typeof ENCODINGS)[number];
/** What `TextDecoder` calls them. It takes a mark at the start away by itself. */
export const DECODERS: Readonly<Record<Encoding, string>> = { utf8: 'utf-8', utf16le: 'utf-16le', utf16be: 'utf-16be', windows1252: 'windows-1252' };

export interface Decoded {
  text: string;
  encoding: Encoding;
  /** What the person should know about how the bytes were read. */
  note: string | null;
}

export const unreadableNote = (count: number): Said =>
  phraseCount(count, 'One character of this file couldn’t be read. In its place stands “\ufffd”.', '{count} characters of this file couldn’t be read. In their place stands “\ufffd”.');
/** Enough to tell UTF-16 without a mark: every other byte of most texts is 0 then. */
const LOOKED_AT = 1000;

/**
 * Finds out how a file is written, piece by piece: UTF-8, UTF-16, or else Windows-1252, in which every byte is a sign. A few broken places make no other
 * encoding of UTF-8: letters like "ü" are two or more bytes there that fit together, and in Windows-1252 that hardly ever happens by chance.
 */
export class EncodingFinder {
  readonly #strict = new TextDecoder('utf-8', { fatal: true });
  readonly #tolerant = new TextDecoder('utf-8');
  #letters = 0;
  #broken = 0;
  #start: number[] = [];
  #isUtf8 = true;

  write(bytes: Uint8Array): void {
    if (this.#start.length < LOOKED_AT) this.#start.push(...bytes.subarray(0, LOOKED_AT - this.#start.length));
    if (this.#isUtf8) this.#try(() => this.#strict.decode(bytes, { stream: true }));
    this.#count(this.#tolerant.decode(bytes, { stream: true }));
  }
  /** Characters that can't be read if the file is taken as UTF-8. */
  get unreadable(): number { return this.#isUtf8 ? 0 : this.#broken; }
  end(): Encoding {
    if (this.#isUtf8) this.#try(() => this.#strict.decode());
    this.#count(this.#tolerant.decode());
    const [first, second, third] = this.#start;
    if (first === 0xff && second === 0xfe) return 'utf16le';
    if (first === 0xfe && second === 0xff) return 'utf16be';
    const zeros = (from: number): number => this.#start.filter((byte, at) => at % 2 === from && byte === 0).length / (this.#start.length / 2);
    if (this.#start.length >= 4 && zeros(0) + zeros(1) > 0.4 && Math.min(zeros(0), zeros(1)) < 0.1) return zeros(1) > zeros(0) ? 'utf16le' : 'utf16be';
    const hasMark = first === 0xef && second === 0xbb && third === 0xbf;
    return this.#isUtf8 || hasMark || (this.#letters > 0 && this.#letters >= this.#broken) ? 'utf8' : 'windows1252';
  }
  #count(text: string): void {
    for (let at = 0; at < text.length; at += 1) {
      const code = text.charCodeAt(at);
      if (code === 0xfffd) this.#broken += 1; else if (code > 0x7f) this.#letters += 1;
    }
  }
  #try(decode: () => unknown): void { try { decode(); } catch { this.#isUtf8 = false; } }
}

/** Reads a CSV file's bytes as UTF-8, UTF-16, or else Windows-1252. */
export function decodeBytes(bytes: Uint8Array): Decoded {
  const finder = new EncodingFinder();
  finder.write(bytes);
  const encoding = finder.end();
  const note = encoding === 'windows1252' ? t('These bytes are not UTF-8. The file was read as Windows-1252.')
    : encoding === 'utf8' && finder.unreadable > 0 ? spoken(unreadableNote(finder.unreadable)) : null;
  return { text: new TextDecoder(DECODERS[encoding]).decode(bytes), encoding, note };
}
