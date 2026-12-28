import { phrase } from '@sharetable/shared';
import { Untranslatable } from './parse.ts';

/** What a part of a formula is, as far as it matters for the translation. `interval`: only good for moving a date. */
export type Kind = 'text' | 'number' | 'boolean' | 'date' | 'duration' | 'list' | 'interval' | 'unknown';
export interface Part { text: string; kind: Kind; /** A plain text in the formula, not worked out. */ literal?: string; /** For an interval: how many of what. */ steps?: { count: number; unit: string } }
type Translation = (args: readonly Part[]) => Part;
interface Known { args: readonly [least: number, most: number]; to: Translation }

export const quoted = (text: string): string => `"${text.replace(/[\\"]/g, '\\$&').replaceAll('\n', '\\n').replaceAll('\t', '\\t').replaceAll('\r', '\\r')}"`;
const joined = (args: readonly Part[]): string => args.map(({ text }) => text).join(', ');
const part = (kind: Kind, text: string): Part => ({ kind, text });
/** The same function under our name. */
const as = (name: string, kind: Kind, least = 1, most = least): Known => ({ args: [least, most], to: (args) => part(kind, `${name}(${joined(args)})`) });
const comparison = (sign: string): Known => ({ args: [2, 2], to: ([a, b]) => part('boolean', `(${a!.text} ${sign} ${b!.text})`) });
/** Theirs take exactly two numbers, ours a list, and there a list would mean something else. */
const ofNumbers = (name: string): Known => ({ args: [2, 2], to: (args) => {
  if (args.some(({ kind }) => kind !== 'number' && kind !== 'duration')) throw new Untranslatable(phrase('The larger or smaller of two values is only possible with numbers here'));
  return part(args[0]!.kind, `${name}(${joined(args)})`);
} });
const ofList = (name: string, kind: Kind): Known => ({ args: [1, 1], to: ([list]) => {
  if (list!.kind !== 'list') throw new Untranslatable(phrase('It sums up something that is no list here'));
  return part(kind, `${name}(${list!.text})`);
} });
const operator = (sign: string): Known => ({ args: [2, 2], to: ([a, b]) => {
  if ([a, b].some((one) => one!.kind !== 'number' && one!.kind !== 'duration')) throw new Untranslatable(phrase('It calculates with something that is no number here'));
  return part([a, b].some((one) => one!.kind === 'duration') ? 'duration' : 'number', `(${a!.text} ${sign} ${b!.text})`);
} });

const UNITS: Readonly<Record<string, string>> = { second: 'seconds', minute: 'minutes', hour: 'hours', day: 'days', week: 'weeks', month: 'months', quarter: 'quarters', year: 'years' };
const unitOf = (text: string): string => UNITS[text.toLowerCase().replace(/s$/, '')] ?? fail(phrase('It uses a unit of time that is not known here'));
const fail = (why: string): never => { throw new Untranslatable(why); };

function interval([value]: readonly Part[]): Part {
  const found = /^\s*(-?\d{1,6})\s+([a-z]+)\s*$/i.exec(value!.literal ?? '');
  if (!found) return fail(phrase('It uses a period of time that can’t be read'));
  return { kind: 'interval', text: '', steps: { count: Number(found[1]), unit: unitOf(found[2]!) } };
}
function moved(date: Part, { steps }: Part, direction: 1 | -1): Part { return part('date', `DATEADD(${date.text}, ${steps!.count * direction}, "${steps!.unit}")`); }

/** One sign for numbers, texts and dates there. Here each has its own. */
function add([a, b]: readonly Part[]): Part {
  const [one, other] = [a!, b!];
  if (one.kind === 'date' && other.kind === 'interval') return moved(one, other, 1);
  if (one.kind === 'interval' && other.kind === 'date') return moved(other, one, 1);
  if (one.kind === 'text' && other.kind === 'text') return part('text', `(${one.text} & ${other.text})`);
  return operator('+').to([one, other]);
}
function minus([a, b]: readonly Part[]): Part {
  const [one, other] = [a!, b!];
  if (one.kind === 'date' && other.kind === 'interval') return moved(one, other, -1);
  if (one.kind === 'date' && other.kind === 'date') return part('duration', `DATETIME_DIFF(${one.text}, ${other.text}, "seconds")`);
  return operator('-').to([one, other]);
}

/** Their patterns for dates to ours. Letters that stand for something else are refused, because the result would look right and be wrong. */
const PATTERN = /YYYY|YY|MM|DD|HH24|HH12|HH|MI|SS|AM|PM|[^A-Za-z"]+/gy;
const LETTERS: Readonly<Record<string, string>> = { HH24: 'HH', HH12: 'hh', HH: 'hh', MI: 'mm', SS: 'ss', AM: 'A', PM: 'A' };
function patternOf(value: Part): string {
  let [end, pattern] = [0, ''];
  for (const match of (value.literal ?? fail(phrase('It works out the format of a date'))).matchAll(PATTERN)) { end = match.index + match[0].length; pattern += LETTERS[match[0]] ?? match[0]; }
  return end === value.literal!.length ? quoted(pattern) : fail(phrase('It uses a format for dates that has no counterpart here'));
}

/** By their name. Whoever isn't here has no counterpart, and the field becomes text with the last results. */
export const FUNCTIONS: Readonly<Record<string, Known>> = {
  concat: { args: [1, 100], to: (args) => part('text', `CONCATENATE(${joined(args)})`) },
  upper: as('UPPER', 'text'), lower: as('LOWER', 'text'), trim: as('TRIM', 'text'), left: as('LEFT', 'text', 2), right: as('RIGHT', 'text', 2), length: as('LEN', 'number'),
  replace: as('SUBSTITUTE', 'text', 3), regex_replace: as('REGEX_REPLACE', 'text', 3), encode_uri_component: as('ENCODE_URL_COMPONENT', 'text'),
  contains: { args: [2, 2], to: ([text, part_]) => part('boolean', `(FIND(${part_!.text}, ${text!.text}) > 0)`) },
  search: { args: [2, 2], to: ([text, part_]) => part('number', `FIND(${part_!.text}, ${text!.text})`) },
  totext: { args: [1, 1], to: ([value]) => part('text', `CONCATENATE(${value!.text})`) }, tonumber: as('VALUE', 'number'),
  isblank: { args: [1, 1], to: ([value]) => part('boolean', `(${value!.text} = BLANK())`) },
  when_empty: { args: [2, 2], to: ([value, other]) => part(value!.kind, `IF(${value!.text} = BLANK(), ${other!.text}, ${value!.text})`) },
  if: { args: [3, 3], to: (args) => part(args[1]!.kind === args[2]!.kind ? args[1]!.kind : 'unknown', `IF(${joined(args)})`) },
  and: as('AND', 'boolean', 2), or: as('OR', 'boolean', 2), not: as('NOT', 'boolean'),
  equal: comparison('='), not_equal: comparison('!='), greater_than: comparison('>'), greater_than_or_equal: comparison('>='), less_than: comparison('<'), less_than_or_equal: comparison('<='),
  add: { args: [2, 2], to: add }, minus: { args: [2, 2], to: minus }, multiply: operator('*'), divide: operator('/'), mod: as('MOD', 'number', 2),
  greatest: ofNumbers('MAX'), least: ofNumbers('MIN'),
  round: as('ROUND', 'number', 2), floor: as('FLOOR', 'number'), ceil: as('CEILING', 'number'), abs: as('ABS', 'number'), sqrt: as('SQRT', 'number'), power: as('POWER', 'number', 2), exp: as('EXP', 'number'),
  int: { args: [1, 1], to: ([value]) => part('number', `ROUNDDOWN(${value!.text}, 0)`) }, trunc: { args: [1, 1], to: ([value]) => part('number', `ROUNDDOWN(${value!.text}, 0)`) },
  // Theirs ask whether a number is even. Ours of the same name round it.
  even: { args: [1, 1], to: ([value]) => part('boolean', `(MOD(${value!.text}, 2) = 0)`) }, odd: { args: [1, 1], to: ([value]) => part('boolean', `(MOD(${value!.text}, 2) != 0)`) },
  today: as('TODAY', 'date', 0), now: as('NOW', 'date', 0), year: as('YEAR', 'number'), month: as('MONTH', 'number'), day: as('DAY', 'number'), second: as('SECOND', 'number'),
  date_interval: { args: [1, 1], to: interval },
  date_diff: { args: [3, 3], to: ([unit, from, to]) => part('number', `DATETIME_DIFF(${to!.text}, ${from!.text}, "${unitOf(unit!.literal ?? '')}")`) },
  datetime_format: { args: [2, 2], to: ([date, pattern]) => part('text', `DATETIME_FORMAT(${date!.text}, ${patternOf(pattern!)})`) },
  todate: { args: [2, 2], to: ([text, pattern]) => part('date', `DATETIME_PARSE(${text!.text}, ${patternOf(pattern!)})`) },
  sum: ofList('SUM', 'number'), avg: ofList('AVERAGE', 'number'), min: ofList('MIN', 'number'), max: ofList('MAX', 'number'), count: ofList('COUNTA', 'number'),
  join: { args: [2, 2], to: ([list, separator]) => (list!.kind === 'list' ? part('text', `ARRAYJOIN(${joined([list!, separator!])})`) : fail(phrase('It joins something that is no list here'))) },
};
