import { fixed, locale, percentOf, speech } from '@sharetable/shared';
import type { Field, StoredCell } from '@sharetable/shared';
import { isCellError, itemsOf, lookOf } from '../cells/context.ts';
import type { CellContext } from '../cells/context.ts';
import { cellText } from '../cells/text.ts';

/** Making one is slow, and a file has thousands of cells. */
const kept = new Map<string, Intl.DateTimeFormat>();
function dayInWords(day: string, dateStyle: 'long' | 'medium'): string {
  const where = speech().language === 'en' && dateStyle === 'long' ? 'en-US' : locale();
  const key = `${where} ${dateStyle}`;
  const format = kept.get(key) ?? new Intl.DateTimeFormat(where, { dateStyle, timeZone: 'UTC' });
  kept.set(key, format);
  const at = Date.parse(day);
  return Number.isNaN(at) ? day : format.format(at);
}
const isEnglish = (): boolean => speech().language === 'en';
const inDigits = (value: number, precision: number | null): string => (precision === null ? cellNumber(value) : fixed(value, precision).replace(/^-(?=[0.]*$)/, '')).replace('.', isEnglish() ? '.' : ',');
/** Without an exponent, and with no more digits than the screen has. */
const cellNumber = (value: number): string => (Math.abs(value) >= 1e21 ? String(value) : value.toFixed(10).replace(/\.?0+$/, '').replace(/^-0$/, '0'));
/** "-€5.00" and "-5,00 €" */
function withSymbol(number: string, symbol: string): string {
  if (!isEnglish()) return `${number} ${symbol}`;
  return number.startsWith('-') ? `-${symbol}${number.slice(1)}` : `${symbol}${number}`;
}

/**
 * A cell in a CSV file as the screen shows it, in the language of whoever asked. The signs that part thousands are left out and spaces are plain ones:
 * a spreadsheet program takes a number with other spaces than its own for a text.
 */
export function shownText(field: Field, cell: StoredCell, context: CellContext): string {
  const shown = lookOf(field, context);
  if (!shown || cell === null || isCellError(cell)) return cellText(field, cell, context);
  const all = (text: (value: number) => string): string => itemsOf(field, cell).map((value) => (typeof value === 'number' ? text(value) : cellText(shown, value, context))).join(isEnglish() ? ', ' : '; ');
  switch (shown.type) {
    case 'number': return all((value) => inDigits(value, shown.options.precision));
    case 'formula': case 'rollup': return all((value) => inDigits(value, null));
    case 'currency': return all((value) => withSymbol(inDigits(value, shown.options.precision), shown.options.symbol));
    case 'percent': return all((value) => `${inDigits(percentOf(value), shown.options.precision)}${isEnglish() ? '' : ' '}%`);
    case 'date': case 'dateTime': {
      const { format } = shown.options;
      if (format !== 'friendly' && format !== 'local') return cellText(field, cell, context);
      const plain = { ...shown, options: { ...shown.options, format: 'iso' } } as Field;
      return itemsOf(field, cell).map((value) => cellText(plain, value, context).replace(/^\d{4}-\d\d-\d\d/, (day) => dayInWords(day, format === 'friendly' ? 'long' : 'medium'))).join(', ');
    }
    default: return cellText(field, cell, context);
  }
}
