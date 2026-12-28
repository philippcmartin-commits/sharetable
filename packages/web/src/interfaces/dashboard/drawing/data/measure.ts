import { locale, speech, t } from '@sharetable/shared';
import type { DashboardItem, FieldDescription, Id, TableDescription } from '@sharetable/shared';
import { textOf } from '../../../../fields/format.ts';
import { withPercent, withSymbol } from '../../../../fields/numerals.ts';
import { isNumeric, lookOf } from '../../../../fields/look.ts';
import type { Look } from '../../../../fields/look.ts';
import { summaryName, summaryText } from '../../../../grid/summaryText.ts';

/** What is measured, and how its numbers are written. */
export interface Measure {
  how: Extract<DashboardItem, { kind: 'number' }>['measure']['how']; /** null: nothing is measured but records, or the field isn't there any more. */ field: FieldDescription | null; look: Look;
  /** "Records", "Sum of Amount". */ name: string;
  /** The values of two groups can be added up. Two averages can't. */ adds: boolean;
  /** No value lies between two whole numbers. */ isWhole: boolean;
}
const PLAIN: Look = { as: 'number', precision: null };
/** Longer numbers would only be read digit by digit. */
const MOST_DIGITS = 1e15;

export function measureOf({ how, fieldId }: { how: Measure['how']; fieldId: Id<'field'> | null }, table: TableDescription, timeZone: string): Measure {
  const field = table.fields.find((one) => one.id === fieldId) ?? null;
  const found = field && lookOf(field, { timeZone, tables: [table] });
  const look = found && (isNumeric(found) || ['rating', 'date', 'dateTime'].includes(found.as)) ? found : PLAIN;
  const isWhole = how === 'count' || (how !== 'average' && ((look.as === 'number' || look.as === 'currency' ? look.precision === 0 : look.as === 'rating')));
  return { how, field, look, name: nameOf(how, field, look), adds: how === 'count' || how === 'sum', isWhole };
}
function nameOf(how: Measure['how'], field: FieldDescription | null, look: Look): string {
  if (how === 'count') return t('Records');
  const name = summaryName(how, look);
  if (!field) return name;
  return how === 'min' || how === 'max' ? t('{summary} {field}', { summary: name, field: field.name }) : t('{summary} of {field}', { summary: name, field: field.name });
}
/** The exact value. */
export function valueText(value: number | string | null, { how, field, look }: Measure): string {
  if (value === null) return '–';
  if (typeof value === 'number' && Math.abs(value) >= 1e21) return dressed(value, look, power);
  if (how === 'count') return typeof value === 'number' ? new Intl.NumberFormat(locale()).format(value) : value;
  if (field) return summaryText({ field, look, kind: how }, value);
  return typeof value === 'number' ? textOf(value, { as: 'number', precision: Number.isInteger(value) ? 0 : 2 }) : value;
}

/** "15.3K" with a large K in all of English. */
const COMPACT = speech().language === 'en' ? 'en-US' : locale();
const brief = new Intl.NumberFormat(COMPACT, { notation: 'compact', maximumFractionDigits: 3 });
const briefest = new Intl.NumberFormat(COMPACT, { notation: 'compact', maximumSignificantDigits: 3 });
const scientific = new Intl.NumberFormat(locale(), { notation: 'scientific', maximumSignificantDigits: 3 });
type Write = (value: number) => string;
const power: Write = (value) => scientific.format(value);
/** In what people count: per cent and not hundredths, hours and not seconds. */
const counted = (value: number, look: Look): number => Number((look.as === 'percent' ? value * 100 : look.as === 'duration' ? value / 3600 : value).toPrecision(12));
function dressed(value: number, look: Look, write: Write): string {
  const number = counted(value, look);
  switch (look.as) {
    case 'percent': return withPercent(write(number));
    case 'duration': return `${write(number)} h`;
    case 'currency': return withSymbol(write(number), look.symbol);
    default: return write(number);
  }
}
/** Three digits at most, where the exact value has no room: "€15.3K". */
export function briefText(value: number | null, measure: Measure): string {
  return value === null ? valueText(value, measure) : dressed(value, measure.look, Math.abs(value) >= MOST_DIGITS ? power : (number) => briefest.format(number));
}
/** The exact value if it is short. */
export function shortText(value: number, measure: Measure): string {
  const text = valueText(value, measure);
  return text.length <= 9 ? text : briefText(value, measure);
}
/** The lines of an axis, all written in the same way. */
export function axisTexts(steps: readonly number[], { look }: Measure): string[] {
  const step = (steps[1] ?? 1) - (steps[0] ?? 0);
  if (look.as === 'duration' && step % 3600 !== 0) return steps.map((value) => textOf(value, { as: 'duration', format: step % 60 === 0 ? 'h:mm' : 'h:mm:ss' }));
  const largest = Math.max(...steps.map((value) => Math.abs(counted(value, look))));
  const digits = Math.max(0, -Math.floor(Math.log10(counted(step, look)) + 1e-9));
  const all = (write: Write): string[] => steps.map((value) => (value === 0 ? '0' : dressed(value, look, write)));
  if (largest >= MOST_DIGITS || digits > 6) return all(power);
  const short = all((value) => brief.format(value));
  if (largest >= 10_000 && new Set(short).size === short.length) return short;
  const exact = new Intl.NumberFormat(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return all((value) => exact.format(value));
}
