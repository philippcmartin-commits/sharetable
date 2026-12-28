import { locale, plainShape, summariesOf, t } from '@sharetable/shared';
import type { FieldDescription, Summary, SummaryValue } from '@sharetable/shared';
import { textOf } from '../fields/format.ts';
import type { Look } from '../fields/look.ts';

const COUNTS = new Intl.NumberFormat(locale());
export interface Asked { field: FieldDescription; look: Look; kind: Summary }
const DATE_NAMES = { min: t('Earliest'), max: t('Latest') };
const SUMMARY_NAMES: Readonly<Record<Summary, string>> = {
  filled: t('Filled'), empty: t('Empty'), unique: t('Different'), sum: t('Sum'), average: t('Average'), median: t('Median'), min: t('Smallest'), max: t('Largest'), checked: t('Checked'), unchecked: t('Not checked'),
};
/** Dates are not small or large. */
export const summaryName = (kind: Summary, look: Look): string => ((look.as === 'date' || look.as === 'dateTime') && (kind === 'min' || kind === 'max') ? DATE_NAMES[kind] : SUMMARY_NAMES[kind]);
export function summariesFor(field: FieldDescription, look: Look): readonly Summary[] {
  if (field.type === 'button') return [];
  switch (look.as) {
    case 'number': case 'currency': case 'percent': case 'duration': case 'rating': return summariesOf('number');
    case 'date': case 'dateTime': return summariesOf('date');
    case 'checkbox': return summariesOf('checkbox');
    default: return summariesOf(plainShape(field.type) === 'other' ? 'other' : plainShape(field.type));
  }
}
export function summaryText({ look, kind }: Asked, value: SummaryValue): string {
  if (value === null) return '–';
  if (typeof value === 'number' && !['sum', 'average', 'median', 'min', 'max'].includes(kind)) return COUNTS.format(value);
  // An average of whole numbers is seldom whole, and stars can't be counted in halves.
  if (typeof value === 'number' && (look.as === 'rating' || (look.as === 'number' && (kind === 'average' || kind === 'median')))) return textOf(value, { as: 'number',
    precision: look.as === 'number' && look.precision ? look.precision : Number.isInteger(value) ? 0 : 2 });
  return textOf(value, look);
}
