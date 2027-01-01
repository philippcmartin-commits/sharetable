import { isGroup, list, t, tCount } from '@toastable/shared';
import type { BaseDescription, FilterGroup, TableDescription } from '@toastable/shared';
import { conditionsIn } from '../../../table/viewConfig.ts';
import { filterWords } from '../../filterWords.ts';

const MOST = 2;
/** When a field is there, in one line: "Only there if Stage: Won". What gets too long for that stands in its settings. */
export function conditionWords(showIf: FilterGroup, table: Pick<TableDescription, 'fields'>, base: BaseDescription): string {
  const all = conditionsIn(showIf);
  if (all.length === 0) return t('It depends on a field that you can\'t see.');
  const words = all.flatMap((one) => { const field = table.fields.find(({ id }) => id === one.fieldId); return field ? [`${field.name}: ${filterWords(one, field, base)}`] : []; });
  if (all.length > MOST || words.length < all.length || showIf.items.some(isGroup)) return tCount(all.length, 'Only there under {count} condition', 'Only there under {count} conditions');
  const [first = ''] = words;
  if (words.length === 1) return t('Only there if {condition}', { condition: first });
  return showIf.match === 'all' ? t('Only there if {conditions}', { conditions: list(words) }) : t('Only there if one is true: {conditions}', { conditions: words.join(' · ') });
}
