import { AppError, phrase } from '@sharetable/shared';
import { COMMON_RUNS, COMMON_WORDS } from './commonWords.ts';

/** The same number as in the request schema. Counted again here, because normalising can make a text shorter. */
export const PASSWORD_MIN = 12;
/** A password is common if it consists of at most this many pieces. */
const MAX_PIECES = 4;
const LEET: Readonly<Record<string, string>> = { a: '4@', b: '8', e: '3', g: '9', i: '1!', l: '1!', o: '0', s: '5$', t: '7', z: '2' };
const RUNS = COMMON_RUNS.flatMap((run) => [run, [...run].reverse().join('')]);

/** Throws if the password is too short or easy to guess. `about`: email address and name of the person. */
export function checkNewPassword(password: string, about: readonly string[]): void {
  const text = password.normalize('NFKC');
  if ([...text].length < PASSWORD_MIN) throw new AppError('invalidValue', phrase('The password needs at least {least} characters.', { least: String(PASSWORD_MIN) }), { path: ['password'] });
  if (isCommon(text, about)) throw new AppError('invalidValue', 'This password is easy to guess. Choose another one.', { path: ['password'] });
}

/**
 * Generates the list instead of storing it. Common is what consists of one to four of these pieces and nothing else:
 * - a word from commonWords.ts, or from the person's own name or address, also written with 4 for a, $ for s and so on
 * - a run on the keyboard or in the alphabet, from three characters, forwards or backwards
 * - up to eight digits, so every year, date and short number
 * - one character repeated
 * Capital letters and punctuation make no difference. A short piece repeated over and over, or fewer than five different characters, is common too.
 */
export function isCommon(password: string, about: readonly string[] = []): boolean {
  const text = [...password.normalize('NFKC').toLowerCase()];
  if (new Set(text).size < 5 || repeats(text)) return true;
  const own = about.flatMap((one) => one.normalize('NFKC').toLowerCase().split(/[^\p{L}\p{N}]+/u)).filter((word) => word.length >= 3);
  const words = [...COMMON_WORDS, ...own].map((word) => [...word]);
  // fewest[i]: how many pieces the first i characters need.
  const fewest = Array<number>(text.length + 1).fill(Infinity);
  fewest[0] = 0;
  for (let start = 0; start < text.length; start += 1) {
    const sofar = fewest[start] ?? Infinity;
    if (sofar > MAX_PIECES) continue;
    const reach = (end: number, pieces: number) => { fewest[end] = Math.min(fewest[end] ?? Infinity, pieces); };
    if (!/[\p{L}\p{N}]/u.test(text[start] ?? '')) reach(start + 1, sofar);
    for (const word of words) if (matches(text, start, word)) reach(start + word.length, sofar + 1);
    for (let end = start + 1; end <= text.length; end += 1) {
      const piece = text.slice(start, end);
      const same = piece.every((char) => char === piece[0]);
      const digits = piece.length <= 8 && piece.every((char) => /\d/.test(char));
      const run = piece.length < 3 || RUNS.some((one) => one.includes(piece.join('')));
      if (!same && !digits && !run) break;
      if (digits || piece.length >= 3) reach(end, sofar + 1);
    }
  }
  return (fewest[text.length] ?? Infinity) <= MAX_PIECES;
}

const matches = (text: readonly string[], start: number, word: readonly string[]): boolean =>
  word.every((char, index) => { const found = text[start + index]; return found === char || (found !== undefined && (LEET[char]?.includes(found) ?? false)); });

/** "abcabcabcabc" and "x7!x7!x7!x7!": a unit of up to seven characters, again and again. */
const repeats = (text: readonly string[]): boolean =>
  [1, 2, 3, 4, 5, 6, 7].some((unit) => text.length >= unit * 2 && text.every((char, index) => index < unit || char === text[index - unit]));
