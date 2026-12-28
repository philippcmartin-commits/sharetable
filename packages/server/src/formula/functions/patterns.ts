import type { FormulaEnv, FormulaValue } from '../values.ts';
import type { FormulaFunction } from '../functionTypes.ts';
import { RE2JS } from 're2js';
import { FormulaError, MAX_TEXT, textUpToLimit, toText } from '../values.ts';

const MAX_PATTERN = 1000;
const MAX_CACHED = 200;
/** Several times what 100,000 ordinary replacements need. Only patterns that search to the end again for every match get there. */
const REPLACE_MS = 1000;
/** Newest last; when the map is full, the oldest is dropped. */
const cache = new Map<string, RE2JS>();

/** How much larger than its text a pattern can become: `x{30}` is 30 times an x, and brackets multiply. Rather too high than too low. */
function expandedSize(pattern: string): number {
  const open: number[] = [];
  let total = 0;
  let last = 0;
  for (let at = 0; at < pattern.length; at += 1) {
    const sign = pattern[at];
    const times = sign === '{' ? /^\{(\d+)(?:,(\d*))?\}/.exec(pattern.slice(at, at + 20)) : null;
    if (times) {
      total += last * (Math.max(Number(times[1]), Number(times[2] || 0)) - 1);
      last *= Math.max(1, Number(times[1]), Number(times[2] || 0));
      at += times[0].length - 1;
    } else if (sign === '(') { open.push(total); last = 0; } else if (sign === ')') last = total - (open.pop() ?? 0) + 1;
    else { if (sign === '\\') at += 1; total += 1; last = 1; }
  }
  return total;
}
/** Making a search out of a pattern costs about as much as looking at so many characters for each of its parts. */
const COMPILE_WORK = 20;

const compiled = (pattern: string, env: FormulaEnv): RE2JS => {
  if (pattern.length > MAX_PATTERN) throw new FormulaError('ERROR', 'This pattern is not valid');
  const hit = cache.get(pattern);
  if (hit !== undefined) { cache.delete(pattern); cache.set(pattern, hit); return hit; }
  spend(env, (pattern.length + expandedSize(pattern)) * COMPILE_WORK);
  let re: RE2JS;
  try { re = RE2JS.compile(pattern); }
  catch { throw new FormulaError('ERROR', 'This pattern is not valid'); }
  cache.set(pattern, re);
  if (cache.size > MAX_CACHED) { const oldest = cache.keys().next().value; if (oldest !== undefined) cache.delete(oldest); }
  return re;
};

/** Counted before the work is done, see `PATTERN_WORK`. */
const spend = (env: FormulaEnv, work: number): void => {
  if (!env.patternWork) return;
  env.patternWork.left -= work;
  if (env.patternWork.left < 0) throw tooMuch();
};
const tooMuch = (): FormulaError => new FormulaError('ERROR', 'This pattern is too much work for a text of this length');
const affordable = (pattern: string, text: string, env: FormulaEnv): RE2JS => {
  const re = compiled(pattern, env);
  spend(env, re.programSize() * text.length);
  return re;
};

/** A missing argument counts as blank. */
const arg = (args: readonly FormulaValue[], at: number): FormulaValue => args[at] ?? null;

/** `$1` stands for a group and `$$` for a dollar sign. The length is checked while building, because a short text can otherwise grow to gigabytes. */
function replaceEach(text: string, pattern: string, replacement: string, env: FormulaEnv): string {
  let length = 0;
  const counted = (part: string): string => {
    length += part.length;
    if (length > MAX_TEXT) throw new FormulaError('ERROR', `A text has at most ${MAX_TEXT} characters`);
    return part;
  };
  const re = affordable(pattern, text, env);
  const started = performance.now();
  return textUpToLimit(re.matcher(text).replaceAll((match: string, ...rest: unknown[]) => {
    // A pattern can look to the end of the text again for every match. How far it looked is not known, only how long it took.
    if (performance.now() - started > REPLACE_MS) throw tooMuch();
    const groups = rest.slice(0, rest.findIndex((item) => typeof item === 'number'));
    counted(replacement.replace(/\$(\$|\d)/g, ''));
    return replacement.replace(/\$(\$|\d)/g, (sign, which: string) => {
      if (which === '$') return counted('$');
      if (which === '0') return counted(match);
      return counted(Number(which) <= groups.length ? String(groups[Number(which) - 1] ?? '') : sign);
    });
  }));
}

export const patternFunctions: readonly FormulaFunction[] = [
  {
    name: 'REGEX_MATCH', minArgs: 2, maxArgs: 2, result: 'checkbox',
    run: (args, env) => { const text = toText(arg(args, 0)); return affordable(toText(arg(args, 1)), text, env).test(text); },
    usage: 'REGEX_MATCH(text, pattern)', help: 'Whether the pattern is found anywhere in the text.',
  },
  {
    name: 'REGEX_EXTRACT', minArgs: 2, maxArgs: 2, result: 'text',
    run: (args, env) => {
      const text = toText(arg(args, 0));
      const found = affordable(toText(arg(args, 1)), text, env).exec(text);
      return found ? found[found.length > 1 ? 1 : 0] ?? null : null;
    },
    usage: 'REGEX_EXTRACT(text, pattern)', help: 'The first match of the pattern in the text, or blank. With a group in brackets, only what the first group matched.',
  },
  {
    name: 'REGEX_REPLACE', minArgs: 3, maxArgs: 3, result: 'text',
    run: (args, env) => replaceEach(toText(arg(args, 0)), toText(arg(args, 1)), toText(arg(args, 2)), env),
    usage: 'REGEX_REPLACE(text, pattern, replacement)', help: 'The text with every match replaced; $1 stands for the first group.',
  },
];
