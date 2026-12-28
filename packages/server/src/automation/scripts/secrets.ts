import { SCRIPT_CUT } from '@sharetable/shared';
import { Search } from './search.ts';

/**
 * Hides the secrets of a script in everything that is saved. Only whole ones are looked for. Whoever decides what a script writes, for example the name of a
 * record, sees in the history what was hidden. If a part of a secret were hidden as well, they could guess the value letter by letter.
 */
export interface Hiding {
  /** Something written for people. Where the runner cut it, half a secret can stand, so there as much is taken away as the longest one could be, whatever it is. */ text(text: string): string;
  /** In every text inside, keys too. */ value(value: unknown): unknown;
  /** It was too much to look through, and texts were left out. */ readonly gaveUp: boolean;
}
export class NestedTooDeep extends Error {}
const DEEPEST = 100;
/** A shorter one can be any number. */
const LONG_NUMBER = 8;

const inBase64 = (secret: string): string[] => {
  const bytes = Buffer.from(secret);
  // Inside a longer text, such as "user:password", the same bytes look different depending on where they begin. The first and last characters
  // also depend on their neighbours, so only those in between are looked for.
  return [0, 1, 2].flatMap((shift) => {
    const whole = Buffer.concat([Buffer.alloc(shift), bytes]).toString('base64url');
    const middle = whole.slice(shift === 0 ? 0 : shift + 1, Math.floor(((shift + bytes.length) * 8) / 6));
    return [middle, middle.replaceAll('-', '+').replaceAll('_', '/')];
  });
};
const inJson = (text: string): string => JSON.stringify(text).slice(1, -1);
/** As a browser writes it into the parts of an address, each of which leaves other signs alone. */
function inAddressOf(secret: string): string[] {
  const url = new URL('https://x.invalid/');
  url.search = `?${secret}`;
  url.pathname = `/${secret}`;
  url.username = secret;
  return [url.search.slice(1), url.pathname.slice(1), url.username, encodeURIComponent(secret), encodeURI(secret), new URLSearchParams([['', secret]]).toString().slice(1)];
}
const MARKS: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
function formsOf(secret: string): string[] {
  const inAddress = inAddressOf(secret);
  const small = inAddress.map((form) => form.replace(/%[0-9A-F]{2}/g, (code) => code.toLowerCase()));
  const hex = Buffer.from(secret).toString('hex');
  return [secret, ...inAddress, ...small, inJson(secret), inJson(inJson(secret)), ...inBase64(secret), hex, hex.toUpperCase(), secret.replace(/[&<>"]/g, (mark) => MARKS[mark] ?? mark)];
}

/** The secrets come first: one that is whole can begin before what is taken away. */
function withoutEnds(text: string, longest: number): string {
  const [first = '', ...rest] = text.split(SCRIPT_CUT);
  const kept = [first];
  for (const part of rest) {
    // Piece by piece from the end, so that a text full of cuts takes no longer than another one.
    for (let left = longest; left > 0 && kept.length > 0;) {
      const last = kept.pop() ?? '';
      if (last.length > left) kept.push(last.slice(0, last.length - left));
      left -= last.length;
    }
    kept.push('…', part);
  }
  return kept.join('');
}

export function hiding(secrets: Readonly<Record<string, string>>): Hiding {
  // An address leaves some signs out, and then too little can be left to look for.
  const forms = Object.entries(secrets).flatMap(([name, secret]) => [...new Set(formsOf(secret))].filter((form) => form === secret || form.length >= secret.length)
    .map((form) => ({ form, label: `[secret ${name}]` }))).filter(({ form }) => form !== '');
  const search = new Search(forms);
  const numbers = new Set(Object.values(secrets).filter((secret) => secret.length >= LONG_NUMBER).map(Number).filter((one) => !Number.isNaN(one)));
  const longest = Math.max(0, ...forms.map(({ form }) => form.length));
  const whole = (text: string): string => search.replace(text);
  const value = (given: unknown, depth = 0): unknown => {
    if (typeof given === 'string') return whole(given);
    if (typeof given === 'number') return numbers.has(given) ? whole(String(given)) : given;
    if (typeof given !== 'object' || given === null) return given;
    if (depth >= DEEPEST) throw new NestedTooDeep();
    return Array.isArray(given) ? given.map((item) => value(item, depth + 1)) : Object.fromEntries(Object.entries(given).map(([key, item]) => [whole(key), value(item, depth + 1)]));
  };
  return { text: (text) => withoutEnds(whole(text), longest), value: (given) => value(given), get gaveUp() { return search.gaveUp; } };
}
