import type { FieldType } from '../model/fields.ts';

/** How the numbers and days of a column are written. The server only reads "1234.5" and "2025-12-31", so the rest is brought into that form. */
export interface Writing {
  /** null: there is no sign that tells, for example only "1,234". */ decimal: ',' | '.' | null;
  /** For days with strokes or lines. null: there is no day after the 12th that tells, or two that contradict. */ dayFirst: boolean | null;
}
const SHAPES = {
  ',': /^[-+]?(?:\d{1,3}(?:[.\u00a0\u202f ']\d{3})+|\d+)(?:,\d+)?$/,
  '.': /^[-+]?(?:\d{1,3}(?:[,\u00a0\u202f ']\d{3})+|\d*)(?:\.\d+)?$/,
} as const;
const DAY = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4})(?:(?:,\s*|\s+|T)(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;

/** One sign with three digits after it: "52.520" is a bit more than 52, or more than 52 thousand. */
const OPEN = /^[-+]?[1-9]\d{0,2}[.,]\d{3}$/;
/** What may stand beside a number: a sign for money, a short word like CHF or kr, or a percent sign. */
const BESIDE = /^([-+]?)\s*(?:\p{Sc}|\p{L}{1,3}\.?)\s*(?=[-+\d])|(?<=\d)\s*(?:\p{Sc}|\p{L}{1,3}\.?|%)$/gu;

/** Looks at the values of a whole column one after the other, because one alone often doesn't tell. */
export class WritingFinder {
  readonly #said = { ',': false, '.': false };
  #isDayFirst = false;
  #isMonthFirst = false;
  /** There is a day that can be read both ways. */ #hasOpenDay = false;
  #openNumber: string | null = null;
  /** Signs that really stood before decimals. */ readonly #seen = new Set<',' | '.'>();

  add(raw: string): void {
    const value = raw.trim();
    const day = DAY.exec(value);
    if (day) {
      if (day[2] === '.') return;
      this.#hasOpenDay = true;
      if (Number(day[1]) > 12) this.#isDayFirst = true;
      if (Number(day[3]) > 12) this.#isMonthFirst = true;
      return;
    }
    const plain = value.replace(BESIDE, '$1');
    if (!/^[-+\d.,'\u00a0\u202f ]+$/.test(plain)) return;
    const said = this.#said;
    const [comma, dot] = [plain.lastIndexOf(','), plain.lastIndexOf('.')];
    const at = Math.max(comma, dot);
    if (at < 0) return;
    const sign = comma > dot ? ',' : '.';
    if (OPEN.test(plain)) {
      if (this.#openNumber === null || (this.#openNumber.includes('000') && !plain.endsWith('000'))) this.#openNumber = value;
      return;
    }
    // Several of one sign, and no other, stand between thousands.
    if (Math.min(comma, dot) < 0 && plain.indexOf(sign) !== at) { said[sign === ',' ? '.' : ','] = true; return; }
    said[sign] = true;
    this.#seen.add(sign);
  }
  get writing(): Writing {
    const said = this.#said;
    return { decimal: said[','] === said['.'] ? null : said[','] ? ',' : '.', dayFirst: this.#isDayFirst === this.#isMonthFirst ? null : this.#isDayFirst };
  }
  /** Whether there are days that can be read both ways, and no other value of the column tells which one is right. */
  get isDayUnclear(): boolean { return this.#hasOpenDay && this.writing.dayFirst === null; }
  /** A number like "52.520", if there is one and no other value of the column tells what its sign means. */
  get openNumber(): string | null { return this.writing.decimal === null ? this.#openNumber : null; }
  /** The sign that stands before decimals in this column. null: there are none, or they contradict. */
  get decimalSeen(): Writing['decimal'] { const [one, other] = this.#seen; return other ? null : one ?? null; }
}
function finderOf(values: Iterable<string>): WritingFinder {
  const finder = new WritingFinder();
  for (const value of values) finder.add(value);
  return finder;
}
export const writingOf = (values: Iterable<string>): Writing => finderOf(values).writing;
export const isDayUnclear = (values: Iterable<string>): boolean => finderOf(values).isDayUnclear;
/** The sign before decimals in the other columns of a file, if they agree. It is no proof: a column can come from somewhere else. */
export function decimalOfOthers(finders: readonly WritingFinder[]): Writing['decimal'] {
  const seen = new Set(finders.flatMap(({ decimalSeen }) => decimalSeen ?? []));
  return seen.size === 1 ? [...seen][0]! : null;
}
/** For what the column doesn't tell. `others`: what the other columns say. Spreadsheets write a semicolon between values exactly where the comma is taken for decimals, and those countries put the day first. */
export const settled = ({ decimal, dayFirst }: Writing, separator: string, others: Writing['decimal'] = null): { decimal: ',' | '.'; dayFirst: boolean } =>
  ({ decimal: decimal ?? others ?? (separator === ';' ? ',' : '.'), dayFirst: dayFirst ?? (separator === ';' || isDayFirstIn()) });
/** Where people of this browser's language put the day. */
function isDayFirstIn(locale?: string): boolean {
  const order = new Intl.DateTimeFormat(locale).formatToParts(new Date(0)).map(({ type }) => type);
  return order.indexOf('day') < order.indexOf('month');
}

/** Types whose values are read by the sign for decimals. */
export const DECIMAL_TYPES: ReadonlySet<FieldType> = new Set(['number', 'currency', 'percent', 'rating']);
/** More digits than a time keeps. */
export const FINE_TIME = /^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}\.\d{3})(\d+)/;
/** The value as the server reads it for a field of this type. What isn't understood stays as it is, so it is marked and reported. */
export function readable(type: FieldType, value: string, { decimal, dayFirst }: Writing): string {
  const text = value.trim();
  if (text === '') return value;
  if (DECIMAL_TYPES.has(type)) return number(text, decimal) ?? value;
  if (type === 'dateTime' && FINE_TIME.test(text)) return text.replace(FINE_TIME, '$1');
  if (type === 'date' || type === 'dateTime') return day(type, text, dayFirst) ?? value;
  return value;
}
function number(text: string, decimal: Writing['decimal']): string | null {
  const found = /^([^\d.+-]*)([-+]?[\d.,'\u00a0\u202f ]*\d)(.*)$/.exec(text);
  if (!found) return null;
  const [, before = '', body = '', after = ''] = found;
  const sign = decimal ?? '.';
  // Without a sign that tells, "1,234" stays as it is.
  if (!SHAPES[sign].test(body) || (decimal === null && /[,' \u00a0\u202f]/.test(body))) return null;
  const plain = body.replace(sign === ',' ? /[.\u00a0\u202f ']/g : /[,\u00a0\u202f ']/g, '').replace(',', '.').replace(/^\+/, '');
  return `${before}${plain}${after}`;
}
function day(type: 'date' | 'dateTime', text: string, dayFirst: boolean | null): string | null {
  const found = DAY.exec(text);
  if (!found) return null;
  const [, first = '', sign, second = '', year = '', hour, minute, seconds] = found;
  // With dots the day always comes first.
  const isDayFirst = sign === '.' ? true : dayFirst;
  if (isDayFirst === null) return null;
  const [date, month] = isDayFirst ? [first, second] : [second, first];
  const iso = `${year}-${month.padStart(2, '0')}-${date.padStart(2, '0')}`;
  if (type === 'date') return hour === undefined ? iso : null;
  return `${iso}T${(hour ?? '00').padStart(2, '0')}:${minute ?? '00'}${seconds ? `:${seconds}` : ''}`;
}
/** Digits after the sign for decimals, of the value with the most. */
export function precisionOf(values: Iterable<string>, writing: Writing): number {
  let most = 0;
  for (const value of values) most = Math.max(most, /\.(\d+)$/.exec(readable('number', value, writing).trim())?.[1]?.length ?? 0);
  return Math.min(8, most);
}
