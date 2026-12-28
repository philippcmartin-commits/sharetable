import type { DashboardItem, FieldDescription, Id, TableAccess } from '@sharetable/shared';
import { revisionOfShown } from '../structure/describe.ts';
import { shownAs } from '../structure/shownAs.ts';
import type { Look } from './fits.ts';

/**
 * The fields a number or a chart is made of, if the page doesn't show them otherwise. What the drawing needs to write a value,
 * and not where it comes from. The answer has no value of them either.
 */
export function measuredFields(item: DashboardItem | null, access: TableAccess, { field: find }: Pick<Look, 'field'>): FieldDescription[] {
  if (item?.kind !== 'number' && item?.kind !== 'chart') return [];
  const used = new Set<Id<'field'> | null>([item.measure.fieldId, ...(item.kind === 'chart' ? [item.groupBy, item.splitBy] : [])]);
  return [...used].flatMap((id) => {
    const field = id !== null && access.doorFields?.has(id) ? find(id) : undefined;
    const shown = field && shownAs(field, find);
    return shown ? [{ ...shown, access: 'readOnly' as const, revision: revisionOfShown(shown) }] : [];
  });
}
