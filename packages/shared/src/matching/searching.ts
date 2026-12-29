import type { StoredCell } from '../model/cells.ts';
import type { Field } from '../model/fields.ts';
import { cellText, mayContain } from './cellText.ts';
import { itemsOf, lookOf } from './cells.ts';
import type { CellContext } from './cells.ts';
import { zoneOf } from './zones.ts';
import { clockIn, dayIn, moneyIn, numberIn, shareIn } from './written.ts';

type DateFormat = Extract<Field, { type: 'date' }>['options']['format'];
type Write = (value: string | number | boolean) => string;
/** Whether a cell has the text in it. */ type Finder = (cell: StoredCell) => boolean;

/** How the screen writes a value where that isn't what `cellText` writes. null: it is. `shown` is never a lookup. */
export function writerOf(shown: Field, place: string, context: Pick<CellContext, 'timeZone'>): { kind: 'number' | 'date'; write: Write } | null {
  const number = (write: (value: number) => string) => ({ kind: 'number' as const, write: (value: string | number | boolean) => write(Number(value)) });
  const date = (format: DateFormat, zone?: string, clock?: { hour12: boolean }) => {
    if (format !== 'local' && format !== 'friendly') return null;
    return { kind: 'date' as const, write: (value: string | number | boolean) => `${dayIn(place, String(value), format, zone)}${clock && zone ? ` ${clockIn(String(value), clock.hour12, zone)}` : ''}` };
  };
  switch (shown.type) {
    case 'number': return number((value) => numberIn(place, value, shown.options.precision));
    case 'currency': return number((value) => moneyIn(place, numberIn(place, value, shown.options.precision), shown.options.symbol));
    case 'percent': return number((value) => shareIn(place, numberIn(place, Number((value * 100).toPrecision(15)), shown.options.precision)));
    case 'count': case 'autonumber': return number((value) => numberIn(place, value, 0));
    case 'date': return date(shown.options.format);
    case 'dateTime': return date(shown.options.format, zoneOf(shown, context), shown.options);
    case 'createdTime': case 'modifiedTime': return date('local', zoneOf(shown, context), shown.options.withTime ? { hour12: false } : undefined);
    case 'formula': case 'rollup':
      if (shown.options.result === 'number') return number((value) => numberIn(place, value, 0, 10));
      return shown.options.result === 'date' ? date('local') : shown.options.result === 'dateTime' ? date('local', shown.options.timeZone, { hour12: false }) : null;
    default: return null;
  }
}

/** Nobody types the narrow spaces and long minus signs that the screen has. */
const typed = (text: string): string => text.toLowerCase().replace(/[\u00a0\u202f\u2009]/g, ' ').replaceAll('\u2212', '-');
const digitsIn = (text: string): string => text.replace(/\D+/g, '');
/** A result with more digits than this is rounded on the screen, so its last ones are others. */ const MOST_DIGITS = 15;

/**
 * Looks for the text in what the screen shows. null: it can't be there, or whoever looks in `cellText` finds it too.
 * Writing out every number and date takes long, so a cell is only written if the digits fit.
 */
function shownFinder(field: Field, text: string, place: string, context: CellContext): ((cell: StoredCell, plain: string) => boolean) | null {
  const shown = lookOf(field, context);
  const writer = shown && writerOf(shown, place, context);
  const digits = digitsIn(text);
  if (!writer || digits === text) return null;
  const { kind, write } = writer;
  const samples = typed(kind === 'number' ? write(-1_234_567.891) : MONTHS.map((month) => write(`2026-${month}-28${writesDay(shown) ? '' : 'T12:00:00.000Z'}`)).join('\n'));
  // Between the values of a list stands a comma.
  const parts = text.match(/\p{L}+|\D/gu) ?? [];
  if (!parts.every((part) => samples.includes(part) || ', '.includes(part) || (kind === 'date' && /^[ap]m?$/.test(part)))) return null;
  const has = (cell: StoredCell): boolean => typed(itemsOf(field, cell).map(write).join(', ')).includes(text);
  if (kind === 'number') return digits === '' ? null : (cell, plain) => { const there = digitsIn(plain); return (there.length > MOST_DIGITS || there.includes(digits)) && has(cell); };
  const runs = text.match(/\d+/g) ?? [];
  return (cell, plain) => runs.every((run) => plain.includes(run)) && has(cell);
}
const MONTHS = Array.from({ length: 12 }, (_, index) => String(index + 1).padStart(2, '0'));
/** And not a moment. */
const writesDay = (shown: Field): boolean => shown.type === 'date' || ((shown.type === 'formula' || shown.type === 'rollup') && shown.options.result === 'date');

/** For a search in one field. `text` is in lower case, `place` the language and country of whoever searches. null: no cell of this field can have it. */
export function finderFor(field: Field, text: string, place: string | undefined, context: CellContext): Finder | null {
  const isPlain = mayContain(field, text, context);
  const find = place === undefined ? null : shownFinder(field, typed(text), place, context);
  if (!isPlain && !find) return null;
  return (cell) => {
    if (cell === null) return false;
    const plain = cellText(field, cell, context).toLowerCase();
    return (isPlain && plain.includes(text)) || (find !== null && find(cell, plain));
  };
}
