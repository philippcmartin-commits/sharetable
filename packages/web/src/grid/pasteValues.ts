import { readable, settled, writingOf } from '@sharetable/shared';
import type { FieldType, ReadCell, Writing } from '@sharetable/shared';
import { itemsOf } from '../fields/look.ts';
import type { Look } from '../fields/look.ts';
import { clockOf } from '../fields/moments.ts';
import { readDate } from '../fields/editors/DateEditor.tsx';
import { decimalSign } from '../fields/numerals.ts';
import { parseDuration, percentOf } from '../fields/parse.ts';
import type { Column } from './columns.ts';

/** What a copied column holds, whatever its field is called: a formula with a number as its result is a number. */
export interface CopiedField { id: string; type: string; tableId: string; holds?: 'number' | 'day' | 'moment' | null; /** For moments: the days of this time zone were on the screen. */ timeZone?: string }
export function holdsOf(look: Look): Pick<CopiedField, 'holds' | 'timeZone'> {
  switch (look.as) {
    case 'number': case 'currency': case 'percent': case 'duration': case 'rating': return { holds: 'number' };
    case 'date': return look.timeZone === undefined ? { holds: 'day' } : { holds: 'moment', timeZone: look.timeZone };
    case 'dateTime': return { holds: 'moment', timeZone: look.timeZone };
    default: return { holds: null };
  }
}
const NUMBERS: ReadonlySet<FieldType> = new Set(['number', 'currency', 'percent', 'rating', 'duration']);
const OWN_ENTRIES = new Set(['singleSelect', 'multiSelect', 'link', 'attachment']);
/** The value itself if the field takes the same kind, with all its digits, also those that were not on the screen. undefined: only the text can go over. */
export function sameKind(from: CopiedField, value: ReadCell | null, { id, type }: { id: string; type: FieldType }): unknown {
  // Options, records and files are other ones in another field.
  if (from.id === id || (from.type === type && !OWN_ENTRIES.has(type))) return value;
  const isNumber = from.holds === 'number' && NUMBERS.has(type);
  const isDay = (from.holds === 'day' || from.holds === 'moment') && (type === 'date' || type === 'dateTime');
  if (!isNumber && !isDay) return undefined;
  const [first = null, ...others] = itemsOf(value ?? undefined);
  if (first === null) return null;
  if (others.length > 0 || typeof first !== (isNumber ? 'number' : 'string')) return undefined;
  if (from.holds === 'moment' && type === 'date') return clockOf(String(first), from.timeZone ?? 'UTC')?.day;
  return first;
}

/** Has a year in it. Without one, "12.5" is more likely a number than a day in May. */
const WITH_YEAR = /\b\d{4}\b|^\d{1,2}[/. -]\d{1,2}[/. -]\d{2}\b/;
/** A number without what may stand beside it: a sign for money, a code like CHF, or a percent sign. "a3" and "5 kg" are no numbers. */
const bare = (text: string, symbol = ''): string => text.replace(symbol, '').replace(/\p{Sc}|(?<!\p{L})[A-Z]{3}(?!\p{L})|%/u, '').replace(/^([-+])\s+/, '$1').trim();
/** Text from another program as a value for this field. What isn't clear stays as it is, and the server refuses it with a reason. */
export function readText(text: string, { field }: Column, look: Look, column: Writing): unknown {
  const { type } = field;
  if (text.trim() === '') return text;
  if (type === 'duration') return look.as === 'duration' ? parseDuration(text, look.format) ?? text : text;
  if (NUMBERS.has(type)) {
    const plain = readable(type, bare(text, look.as === 'currency' ? look.symbol : ''), { ...column, decimal: settled(column, ',', decimalSign()).decimal });
    return !/^[-+]?(?:\d+\.?|\d*\.\d+)$/.test(plain) ? text : type === 'percent' ? percentOf(Number(plain)) ?? text : Number(plain);
  }
  if (look.as !== 'date' && look.as !== 'dateTime') return text;
  const plain = readable(type, text, column);
  if (plain !== text) return plain;
  // The column doesn't tell where the day stands, so it stands where this field shows it.
  const read = WITH_YEAR.test(text.trim()) ? readDate(text, look, null) : null;
  return read && 'value' in read ? read.value : text;
}
/** Looks at each column of the pasted text as a whole, once, because one value alone often doesn't tell how it is written. */
export function writingsIn(rows: readonly (readonly unknown[])[]): (column: number) => Writing {
  const known = new Map<number, Writing>();
  return (column) => {
    const found = known.get(column) ?? writingOf(rows.map((row) => bare(String(row[column] ?? ''))));
    known.set(column, found);
    return found;
  };
}
