import { t } from '@sharetable/shared';
import type { FieldDescription, TableDescription } from '@sharetable/shared';
import type { MenuItem } from '../../parts/Menu.tsx';
import { may } from '../../structure/rights.ts';

/** `real`: names become links, because their table comes along. `names`: they are linked to a table of this base. `plain`: a link of one's own. `stop`: a link follows names no longer. */
export type Linking = 'real' | 'names' | 'plain' | 'stop';
/** In a copy, what can be done with links, in the menu of a field. In an ordinary table: nothing. */
export function linkingItems(table: TableDescription, { id }: Pick<FieldDescription, 'id'>, onLinking: (what: Linking) => void): MenuItem[] {
  const { sync } = table;
  if (!sync) return [];
  const item = (what: Linking, label: string, why?: string): MenuItem => ({ label, icon: 'link', why, onSelect: () => { onLinking(what); } });
  const mayManage = may(table, 'access.manage');
  const isNames = sync.fields.some((field) => field.fieldId === id && field.isNames);
  const all = [
    ...(isNames && mayManage ? [
      item('real', t('Make it a real link'), whyNotReal(table, id)),
      item('names', t('Link these names to a table here')),
    ] : []),
    ...(mayManage && sync.names.some(({ fieldId }) => fieldId === id) ? [item('stop', t('Stop following the names'))] : []),
    item('plain', t('Add a link to another table')),
  ];
  return all.map((one, index) => (index === 0 ? { ...one, line: true } : one));
}
/** undefined: it can be tried. */
export function whyNotReal({ sync, primaryFieldId }: TableDescription, fieldId: string): string | undefined {
  if (primaryFieldId === fieldId) return t('It names the records here, so it stays a text');
  return sync?.from ? undefined : t('The other base isn\'t open to you');
}
