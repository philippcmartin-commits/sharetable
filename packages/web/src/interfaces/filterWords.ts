import { locale, t, tCount } from '@sharetable/shared';
import type { BaseDescription, Condition, FieldDescription } from '@sharetable/shared';
import { operatorName, sourceOf, valueKind } from '../filter/conditions.ts';

const day = new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', dateStyle: 'medium' });
/** A condition in a few words, without the name of its field: "Done, Late", "is after 3 Dec 2026". */
export function filterWords({ operator, value }: Pick<Condition, 'operator' | 'value'>, field: FieldDescription, base: BaseDescription): string {
  const kind = valueKind(field, operator, base);
  const how = operatorName(operator, kind);
  if (kind === 'none') return how;
  if (kind === 'checkbox') return value === false ? t('not checked') : t('checked');
  if (kind === 'options') {
    const source = sourceOf(field, base);
    const options = source.type === 'singleSelect' || source.type === 'multiSelect' ? source.options.options : [];
    const chosen = [value].flat().map((id) => options.find((option) => option.id === id)?.name ?? t('a deleted option'));
    const names = chosen.length > 2 ? tCount(chosen.length, '{count} option', '{count} options') : chosen.join(', ');
    return ['is', 'isAnyOf', 'hasAnyOf'].includes(operator) ? names : `${how} ${names}`;
  }
  if (kind === 'day' && typeof value === 'object' && 'date' in value && value.date !== '') return `${how} ${day.format(new Date(`${value.date}T12:00:00Z`))}`;
  if (typeof value === 'object' && 'actor' in value) return operator === 'is' ? t('me') : `${how} ${t('me')}`;
  if (kind === 'people' || kind === 'records') return `${how} …`;
  if (typeof value === 'number') return `${how} ${new Intl.NumberFormat(locale()).format(value)}`;
  return typeof value === 'string' ? `${how} ${value}` : `${how} …`;
}
