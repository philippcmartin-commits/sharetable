import type { FormulaValue } from '../values.ts';
import type { FormulaFunction } from '../functionTypes.ts';
import { FormulaError, MAX_TEXT, joined, textUpToLimit as built, toNumber, toText } from '../values.ts';

/** A missing argument counts as blank. */
const arg = (args: readonly FormulaValue[], at: number): FormulaValue => args[at] ?? null;

/** Counts and positions are cut to whole numbers. */
const whole = (value: FormulaValue): number => Math.trunc(toNumber(value));

const count = (value: FormulaValue): number => {
  const n = whole(value);
  if (n < 0) throw new FormulaError('ERROR', 'The count cannot be negative');
  return n;
};

const start = (value: FormulaValue): number => {
  const n = whole(value);
  if (n < 1) throw new FormulaError('ERROR', 'The start must be 1 or more');
  return n;
};

/** Code points, so an emoji of one code point is never cut in half. */
const points = (text: string): string[] => Array.from(text);
/** Position of the needle from the start position on, both counted from 1 in code points. 0: not found. */
const positionOf = (needle: string, text: string, from: number): number => {
  if (needle === '') return 0;
  const at = text.indexOf(needle, points(text).slice(0, from - 1).join('').length);
  return at < 0 ? 0 : points(text.slice(0, at)).length + 1;
};

export const textFunctions: readonly FormulaFunction[] = [
  {
    name: 'CONCATENATE', minArgs: 1, maxArgs: null, result: 'text',
    run: (args) => joined(args.map(toText), ''),
    usage: 'CONCATENATE(text, ...)', help: 'Joins the arguments into one text.',
  },
  {
    name: 'LEFT', minArgs: 2, maxArgs: 2, result: 'text',
    run: (args) => built(points(toText(arg(args, 0))).slice(0, count(arg(args, 1))).join('')),
    usage: 'LEFT(text, count)', help: 'The first count characters of the text.',
  },
  {
    name: 'RIGHT', minArgs: 2, maxArgs: 2, result: 'text',
    run: (args) => {
      const chars = points(toText(arg(args, 0)));
      return built(chars.slice(Math.max(0, chars.length - count(arg(args, 1)))).join(''));
    },
    usage: 'RIGHT(text, count)', help: 'The last count characters of the text.',
  },
  {
    name: 'MID', minArgs: 3, maxArgs: 3, result: 'text',
    run: (args) => {
      const from = start(arg(args, 1)) - 1;
      return built(points(toText(arg(args, 0))).slice(from, from + count(arg(args, 2))).join(''));
    },
    usage: 'MID(text, start, count)', help: 'The count characters of the text starting at start.',
  },
  {
    name: 'LEN', minArgs: 1, maxArgs: 1, result: 'number',
    run: (args) => points(toText(arg(args, 0))).length,
    usage: 'LEN(text)', help: 'The number of characters in the text.',
  },
  {
    name: 'LOWER', minArgs: 1, maxArgs: 1, result: 'text',
    run: (args) => built(toText(arg(args, 0)).toLowerCase()),
    usage: 'LOWER(text)', help: 'The text in lower case.',
  },
  {
    name: 'UPPER', minArgs: 1, maxArgs: 1, result: 'text',
    run: (args) => built(toText(arg(args, 0)).toUpperCase()),
    usage: 'UPPER(text)', help: 'The text in upper case.',
  },
  {
    name: 'TRIM', minArgs: 1, maxArgs: 1, result: 'text',
    run: (args) => built(toText(arg(args, 0)).trim()),
    usage: 'TRIM(text)', help: 'The text without spaces at the two ends.',
  },
  {
    name: 'FIND', minArgs: 2, maxArgs: 3, result: 'number',
    run: (args) => positionOf(toText(arg(args, 0)), toText(arg(args, 1)), start(arg(args, 2) ?? 1)),
    usage: 'FIND(needle, text, start = 1)', help: 'The position of the needle in the text, or 0; upper and lower case differ.',
  },
  {
    name: 'SEARCH', minArgs: 2, maxArgs: 3, result: 'number',
    run: (args) => positionOf(toText(arg(args, 0)).toLowerCase(), toText(arg(args, 1)).toLowerCase(), start(arg(args, 2) ?? 1)) || null,
    usage: 'SEARCH(needle, text, start = 1)', help: 'The position of the needle in the text, or blank; upper and lower case do not differ.',
  },
  {
    name: 'REPLACE', minArgs: 4, maxArgs: 4, result: 'text',
    run: (args) => {
      const chars = points(toText(arg(args, 0)));
      const from = Math.min(start(arg(args, 1)) - 1, chars.length);
      return built(chars.slice(0, from).join('') + toText(arg(args, 3)) + chars.slice(from + count(arg(args, 2))).join(''));
    },
    usage: 'REPLACE(text, start, count, new)', help: 'The text with count characters from start replaced by new.',
  },
  {
    name: 'SUBSTITUTE', minArgs: 3, maxArgs: 4, result: 'text',
    run: (args) => {
      const text = toText(arg(args, 0));
      const old = toText(arg(args, 1));
      const rep = toText(arg(args, 2));
      if (old === '') return text;
      if (arg(args, 3) === null) {
        const parts = text.split(old);
        // Known before it is built: a short text can otherwise grow to gigabytes.
        if (text.length + (parts.length - 1) * (rep.length - old.length) > MAX_TEXT) throw new FormulaError('ERROR', `A text has at most ${MAX_TEXT} characters`);
        return parts.join(rep);
      }
      const which = whole(arg(args, 3));
      if (which < 1) throw new FormulaError('ERROR', 'The occurrence must be 1 or more');
      let at = -old.length;
      for (let i = 0; i < which; i++) { const next = text.indexOf(old, at + old.length); if (next < 0) return text; at = next; }
      return built(text.slice(0, at) + rep + text.slice(at + old.length));
    },
    usage: 'SUBSTITUTE(text, old, new, occurrence)', help: 'The text with old replaced by new, everywhere or in one occurrence.',
  },
  {
    name: 'REPT', minArgs: 2, maxArgs: 2, result: 'text',
    run: (args) => {
      const text = toText(arg(args, 0));
      const n = count(arg(args, 1));
      if (text === '') return '';
      if (n * text.length > MAX_TEXT) throw new FormulaError('ERROR', `A text has at most ${MAX_TEXT} characters`);
      return text.repeat(n);
    },
    usage: 'REPT(text, count)', help: 'The text repeated count times.',
  },
  {
    name: 'T', minArgs: 1, maxArgs: 1, result: 'text',
    run: (args) => {
      const value = arg(args, 0);
      return typeof value === 'string' ? value : null;
    },
    usage: 'T(value)', help: 'The value if it is a text, otherwise blank.',
  },
  {
    name: 'ENCODE_URL_COMPONENT', minArgs: 1, maxArgs: 1, result: 'text',
    run: (args) => {
      let encoded: string;
      try { encoded = encodeURIComponent(toText(arg(args, 0))); }
      catch { throw new FormulaError('ERROR', 'This text cannot be encoded'); }
      return built(encoded);
    },
    usage: 'ENCODE_URL_COMPONENT(text)', help: 'The text encoded for use in a URL.',
  },
];
