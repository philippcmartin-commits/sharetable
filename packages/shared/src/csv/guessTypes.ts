import type { FieldType } from '../model/fields.ts';
import { readable } from './writing.ts';
import type { Writing } from './writing.ts';

/** Types that a column of a CSV file can become without more questions. */
export const IMPORT_TYPES = ['text', 'longText', 'number', 'checkbox', 'date', 'dateTime', 'email', 'url', 'singleSelect'] as const;
export type ImportType = (typeof IMPORT_TYPES)[number];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL = /^https?:\/\/\S+$/i;
const CHECKBOX = /^(?:true|yes|checked|1|x|false|no|unchecked|0)$/i;

/** "192.168.100.200", "301 234 567" and "301 234": groups of digits, as in a number, an address or a phone number. An apostrophe only stands in numbers. */
const GROUPED = /^\d{1,3}(?:(?:([.,\u00a0\u202f ])\d{3})(?:\1\d{3})+|[\u00a0\u202f ]\d{3})$/;
/** Decimals, or less than nothing: only amounts have that. */
const AMOUNT = /^-|[.,](?!\d{3}$)\d+$|^0?[.,]\d+$|\d['\u00a0\u202f ]\d{3}[.,]\d+$|\d'\d/;
/** What a column with yes and no is called. Otherwise 0 and 1 are numbers, as in "Goals". */
const YES_NO_NAME = /^(?:is|has|can|was)[\s_-]|\?$|^(?:yes|true)\s*[/|]\s*(?:no|false)$|^(?:done|active|enabled|disabled|paid|checked|completed|archived|deleted|visible|hidden|published)$/i;
const YES_NO_CODE_NAME = /^(?:is|has|can|was)[A-Z]/;

/** A number the server reads as one, with no leading zero on a whole number, plus sign or more than 15 digits. */
export function isNumberText(value: string): boolean {
  if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value)) return false;
  if (/^-?0\d/.test(value)) return false;
  return value.replace(/\D/g, '').length <= 15;
}

function isDayText(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  try {
    Temporal.PlainDate.from(value, { overflow: 'reject' });
    return true;
  } catch {
    return false;
  }
}

function isDateTimeText(value: string): boolean {
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?$/.exec(value);
  if (!match) return false;
  const raw = match[3] ?? '';
  const zone = raw.length === 5 ? `${raw.slice(0, 3)}:${raw.slice(3)}` : raw;
  const text = `${match[1] ?? ''}T${match[2] ?? ''}${zone}`;
  try {
    if (zone) Temporal.Instant.from(text);
    else Temporal.PlainDateTime.from(text);
    return true;
  } catch {
    return false;
  }
}

function fitsDay(value: string, format: string): boolean {
  if (isDayText(value)) return true;
  const match = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/.exec(value);
  if (!match) return false;
  const first = match[1] ?? '';
  const second = match[2] ?? '';
  const orders: readonly (readonly [string, string])[] = format === 'us' ? [[first, second]]
    : format === 'european' ? [[second, first]]
      : format === 'iso' ? [] : [[first, second], [second, first]];
  return orders.some(([month, day]) => {
    try {
      Temporal.PlainDate.from({ year: Number(match[3]), month: Number(month), day: Number(day) }, { overflow: 'reject' });
      return true;
    } catch {
      return false;
    }
  });
}

function optionOf(options: unknown, key: string): unknown {
  return typeof options === 'object' && options !== null ? (options as Record<string, unknown>)[key] : undefined;
}

/** Whether a text value fits a field of this type as the server converts it. Empty cells fit every type. */
export function fitsType(type: FieldType, value: string, options?: unknown): boolean {
  if (value.trim() === '') return true;
  const text = value.trim();
  switch (type) {
    case 'checkbox': return CHECKBOX.test(text);
    case 'number': return isNumberText(text);
    case 'currency': {
      const symbol = optionOf(options, 'symbol');
      const without = typeof symbol === 'string' && symbol !== '' ? text.replaceAll(symbol, '') : text;
      return isNumberText(without.replace(/^-\s+/, '-').trim());
    }
    case 'percent': return isNumberText(text.endsWith('%') ? text.slice(0, -1) : text);
    case 'duration': return /^-?\d+:[0-5]?\d(?::[0-5]?\d(?:\.\d+)?)?$/.test(text) || isNumberText(text);
    case 'rating': {
      const max = optionOf(options, 'max');
      const limit = typeof max === 'number' ? max : 5;
      const number = Number(text);
      return isNumberText(text) && Number.isInteger(number) && number >= 0 && number <= limit;
    }
    case 'date': {
      const format = optionOf(options, 'format');
      return fitsDay(text, typeof format === 'string' ? format : 'iso');
    }
    case 'dateTime': return isDateTimeText(text);
    case 'email': return EMAIL.test(text);
    case 'url': return URL.test(text);
    case 'singleSelect': return text.length <= 200;
    case 'text': return text.length <= 100_000 && !/[\r\n]/.test(text);
    case 'longText': return text.length <= 100_000;
    default: return true;
  }
}

/** Looks at every value of a column, one after the other. Empty values are ignored; Text is the last answer. */
export class TypeGuess {
  readonly #writing: Writing;
  /** Types that every value so far fits, in the order in which they are taken. */
  #open: ('checkbox' | 'number' | 'date' | 'dateTime' | 'email' | 'url')[] = ['checkbox', 'number', 'date', 'dateTime', 'email', 'url'];
  /** null: too many or too long for options. */ #distinct: Set<string> | null = new Set();
  #isLong = false;
  #hasBreaks = false;
  #isGrouped = false;
  #hasAmount = false;
  /** Yes and no, and not only 1 and 0. */ #hasWords: boolean;
  #count = 0;
  constructor(writing: Writing = { decimal: '.', dayFirst: null }, name = '') { this.#writing = writing; this.#hasWords = YES_NO_NAME.test(name.trim()) || YES_NO_CODE_NAME.test(name.trim()); }

  add(value: string): void {
    if (value.trim() === '') return;
    this.#count += 1;
    if (this.#open.length > 0) this.#open = this.#open.filter((type) => this.#fits(type, value));
    if (this.#distinct) {
      if (value.length <= 60) this.#distinct.add(value);
      if (value.length > 60 || this.#distinct.size > 20) this.#distinct = null;
    }
    if (!this.#isLong && value.length > 200) this.#isLong = true;
    if (!this.#hasBreaks && /[\r\n]/.test(value)) this.#hasBreaks = true;
    const text = value.trim();
    if (!this.#hasWords && text !== '0' && text !== '1') this.#hasWords = true;
    if (GROUPED.test(text)) this.#isGrouped = true; else if (AMOUNT.test(text)) this.#hasAmount = true;
  }
  #fits(type: 'checkbox' | 'number' | 'date' | 'dateTime' | 'email' | 'url', value: string): boolean {
    // A plus sign is a phone number more often than a number.
    if (type === 'number' && value.trim().startsWith('+')) return false;
    return fitsType(type, readable(type, value, this.#writing));
  }
  /** Digits in groups, and nothing that says they are amounts. As text nothing of them gets lost. */
  get #canBeCode(): boolean { return this.#isGrouped && !this.#hasAmount; }
  /** Every value so far is one. */ get isNumber(): boolean { return this.#open[0] === 'number' || this.#open[1] === 'number'; }
  get type(): ImportType {
    if (this.#count === 0) return 'text';
    const first = this.#open.find((type) => (type === 'checkbox' ? this.#hasWords : type !== 'number' || !this.#canBeCode));
    if (first) return first;
    if (this.#hasBreaks) return 'longText';
    if (this.#distinct && this.#count >= this.#distinct.size * 3) return 'singleSelect';
    return this.#isLong ? 'longText' : 'text';
  }
}
export function suggestType(values: readonly string[], writing?: Writing, name?: string): ImportType {
  const guess = new TypeGuess(writing, name);
  for (const value of values) guess.add(value);
  return guess.type;
}
