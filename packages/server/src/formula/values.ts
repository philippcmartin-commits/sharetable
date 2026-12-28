import type { CellError } from '@sharetable/shared';
import { startOfDay } from '../time/zones.ts';

/** A date inside a formula, its own class so that a function can tell it from a number. */
export class FormulaDate {
  /** Without a time: midnight UTC of that day, whatever the time zone. With a time: the instant. */ readonly ms: number;
  readonly hasTime: boolean;
  /** Set by SET_TIMEZONE and SET_LOCALE, read when formatting. */ readonly zone: string | undefined;
  readonly locale: string | undefined;
  constructor(ms: number, hasTime: boolean, show: { zone?: string | undefined; locale?: string | undefined } = {}) {
    if (!Number.isFinite(ms) || Math.abs(ms) > 8.64e15) throw new FormulaError('ERROR', 'This date is out of range');
    this.ms = ms; this.hasTime = hasTime; this.zone = show.zone; this.locale = show.locale;
  }
}
/** null is a blank. Lists come from links, lookups, multiple selects and rollups. */
export type FormulaValue = null | string | number | boolean | FormulaDate | FormulaValue[];

/** Thrown while evaluating. The cell then shows it as a CellError. The message names no cell values. */
export class FormulaError extends Error {
  readonly code: CellError['error'];
  constructor(code: CellError['error'], message: string) { super(message); this.name = 'FormulaError'; this.code = code; }
}

/** What a formula knows besides its arguments. */
export interface FormulaEnv { nowMs: number; timeZone: string; /** What the patterns of this one cell may still cost. */ patternWork?: { left: number } }

/**
 * Time grows with the text and with the pattern, and "((x{0,30}){0,30})" is a pattern of 1,900 steps. One cell gets this many steps times
 * characters, at most about 12 ms. The same formula with the same values ends the same way, however busy the computer is. The one exception is
 * a replacement that works for more than a second, see `REPLACE_MS`.
 */
export const PATTERN_WORK = 500_000;
export const MAX_TEXT = 100_000;
const MAX_LIST = 10_000;
/** Characters of all texts in one list together. */
const MAX_LIST_TEXT = 1_000_000;
export function textUpToLimit(text: string): string {
  if (text.length > MAX_TEXT) throw new FormulaError('ERROR', `A text has at most ${MAX_TEXT} characters`);
  return text;
}
/** Known before it is built: a short text can otherwise grow to gigabytes. */
export function joined(parts: readonly string[], separator: string): string {
  let length = Math.max(0, parts.length - 1) * separator.length;
  for (const part of parts) length += part.length;
  if (length > MAX_TEXT) throw new FormulaError('ERROR', `A text has at most ${MAX_TEXT} characters`);
  return parts.join(separator);
}
/** Every list goes through here while it is built. Several short lists in a row would otherwise grow without end. */
export class ListLimit {
  #items = 0;
  #characters = 0;
  add(item: unknown): void {
    this.#items += 1;
    if (typeof item === 'string') this.#characters += item.length;
    if (this.#items > MAX_LIST) throw new FormulaError('ERROR', `A list has at most ${MAX_LIST} entries`);
    if (this.#characters > MAX_LIST_TEXT) throw new FormulaError('ERROR', `The texts of a list have at most ${MAX_LIST_TEXT} characters together`);
  }
}

/** A list with one item counts as that item, as for a lookup through a single link. */
export const single = (value: FormulaValue): FormulaValue => {
  if (!Array.isArray(value)) return value;
  if (value.length > 1) throw new FormulaError('ERROR', 'A single value is needed, not a list');
  return value.length === 0 ? null : single(value[0] ?? null);
};
export const isBlank = (value: FormulaValue): boolean => value === null || value === '' || (Array.isArray(value) && value.every(isBlank));

/** Blank is 0. Text counts if it is a plain number. */
export function toNumber(input: FormulaValue): number {
  const value = single(input);
  if (value === null || value === '') return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'string' && value.length <= 400 && /^\s*[-+]?(\d+(\.\d*)?|\.\d+)(e[-+]?\d+)?\s*$/i.test(value) && Number.isFinite(Number(value))) return Number(value);
  throw new FormulaError('ERROR', 'A number is needed');
}
export function toText(value: FormulaValue): string {
  if (value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (value instanceof FormulaDate) { const iso = new Date(value.ms).toISOString(); return value.hasTime ? iso : iso.slice(0, 10); }
  return joined(value.map(toText), ', ');
}
export function toBoolean(value: FormulaValue): boolean {
  if (Array.isArray(value)) return value.some(toBoolean);
  return value !== null && value !== '' && value !== 0 && value !== false;
}
/** Takes dates and ISO texts. Anything else is an error; DATETIME_PARSE reads other formats. null stays null. */
export function toDate(input: FormulaValue): FormulaDate | null {
  const value = single(input);
  if (value === null || value === '') return null;
  if (value instanceof FormulaDate) return value;
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) { const ms = Date.parse(value); if (!Number.isNaN(ms)) return new FormulaDate(ms, false); }
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[-+]\d{2}:\d{2})$/.test(value)) { const ms = Date.parse(value); if (!Number.isNaN(ms)) return new FormulaDate(ms, true); }
  }
  throw new FormulaError('ERROR', 'A date is needed');
}
/** The moment a date means: a day without a time starts at midnight in the zone of the formula. */
export const instantOf = (date: FormulaDate, env: FormulaEnv): number =>
  (date.hasTime ? date.ms : startOfDay(new Date(date.ms).toISOString().slice(0, 10), date.zone ?? env.timeZone));
/** All items of all lists in one flat list. Blanks stay in. */
export function flatten(values: readonly FormulaValue[]): Exclude<FormulaValue, FormulaValue[]>[] {
  const flat: Exclude<FormulaValue, FormulaValue[]>[] = [];
  const limit = new ListLimit();
  const add = (value: FormulaValue): void => { if (Array.isArray(value)) value.forEach(add); else { limit.add(value); flat.push(value); } };
  values.forEach(add);
  return flat;
}
