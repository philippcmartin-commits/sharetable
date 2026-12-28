import type { Field, StoredCell } from '@sharetable/shared';
import { zoned } from '../../time/zones.ts';
import { isCellError, isEmptyCell, itemsOf, lookOf } from './context.ts';
import type { CellContext } from './context.ts';
import { cellText, durationText } from './text.ts';

/** With a point and never as 1e-7, which not every program takes for a number. */
export function plainNumber(value: number): string {
  const text = String(value);
  const [, sign = '', first = '', rest = '', power = '0'] = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(text) ?? [];
  if (first === '') return text;
  const digits = first + rest;
  const point = 1 + Number(power);
  return sign + (point <= 0 ? `0.${'0'.repeat(-point)}${digits}` : digits.padEnd(point, '0'));
}
/** 0.07 * 100 is 7.000000000000001 for a computer. Fifteen digits are what it can be trusted with. */
export const trusted = (value: number): number => Number(value.toPrecision(15));

/**
 * The cell as text without losing anything, for a field that becomes a text. It looks as before where that says it all;
 * a number that was shown rounded gets all its digits, and a time its seconds.
 */
export function fullText(field: Field, cell: StoredCell, context: CellContext): string {
  const shown = lookOf(field, context);
  if (!shown || isEmptyCell(cell) || isCellError(cell)) return cellText(field, cell, context);
  return itemsOf(field, cell).map((value) => {
    if (typeof value === 'number') return numberText(shown, value, context);
    return isTime(shown) ? withSeconds(shown, String(value), context) : cellText(shown, inCell(shown, value), context);
  }).join(', ');
}
/** One value of a field that is no lookup, the way its cell has it. */
export const inCell = (field: Field, value: string | number | boolean): StoredCell =>
  (['multiSelect', 'multiUser', 'link', 'attachment'].includes(field.type) ? [value] : value) as StoredCell;

function numberText(field: Field, value: number, context: CellContext): string {
  const digits = (exact: number, precision: number): string => { const usual = exact.toFixed(precision); return Number(usual) === exact && !usual.includes('e') ? usual : plainNumber(exact); };
  switch (field.type) {
    case 'number': return digits(value, field.options.precision);
    case 'currency': return `${value < 0 ? '-' : ''}${field.options.symbol}${digits(Math.abs(value), field.options.precision)}`;
    case 'percent': return `${digits(trusted(value * 100), field.options.precision)}%`;
    case 'duration': return durationWhole(value, cellText(field, value, context));
    default: return plainNumber(value);
  }
}
/** `usual` has as many parts as the field shows. It stays if they are all there is. */
function durationWhole(value: number, usual: string): string {
  const [hours = 0, minutes = 0, seconds = 0] = usual.replace('-', '').split(':').map(Number);
  const exact = trusted(Math.abs(value));
  if (trusted(hours * 3600 + minutes * 60 + seconds) === exact) return usual;
  const whole = Math.trunc(exact);
  return `${value < 0 ? '-' : ''}${durationText(whole, 'h:mm:ss')}${plainNumber(trusted(exact - whole)).slice(1)}`;
}

/** Fields that show a time of the day. */
export const isTime = (field: Field): boolean => field.type === 'dateTime' || ((field.type === 'createdTime' || field.type === 'modifiedTime') && field.options.withTime)
  || ((field.type === 'formula' || field.type === 'rollup') && field.options.result === 'dateTime');
/** The zone a field shows its times in. */
export const zoneOf = (field: Field, context: CellContext): string =>
  (field.type === 'dateTime' || field.type === 'formula' || field.type === 'rollup' ? field.options.timeZone : null) ?? context.timeZone;
function withSeconds(field: Field, iso: string, context: CellContext): string {
  const { second, millisecond } = zoned(Date.parse(iso), zoneOf(field, context));
  const seconds = second + millisecond === 0 ? '' : `:${String(second).padStart(2, '0')}${millisecond === 0 ? '' : `.${String(millisecond).padStart(3, '0')}`}`;
  // Behind the minutes, so before "am" or "pm".
  return cellText(field, iso, context).replace(/(?:am|pm)?$/, (half) => seconds + half);
}
