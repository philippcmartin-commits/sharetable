import { READ_ONLY_TYPES, t } from '@sharetable/shared';
import type { TableDescription } from '@sharetable/shared';
import { changedFields } from '../grid/columns.ts';
import type { Column, GridConfig } from '../grid/columns.ts';
import type { MenuItem } from '../parts/Menu.tsx';
import { linkingItems } from '../syncs/linking/items.ts';
import type { Linking } from '../syncs/linking/items.ts';
import { whyKept } from '../syncs/signs.ts';

/** What can be done with the field itself, for everyone. */
export interface FieldActions {
  onChange: () => void; onDescribe: () => void; onDuplicate: (withValues: boolean) => void; onInsert: (side: 'left' | 'right') => void; onDelete: () => void; /** Only asked for a copy. */ onLinking: (what: Linking) => void;
}
interface Asked {
  table: TableDescription; config: GridConfig; column: Column; change: (changes: Partial<GridConfig>) => void;
  onSummary: () => void; onWidth: () => void; onDependencies: () => void;
  /** null: this person may not change fields. */ actions: FieldActions | null;
}

/** What the head of a column offers: the field itself, and how the view uses it. */
export function fieldMenu({ table, config, column: { field, isPrimary }, change, onSummary, onWidth, onDependencies, actions }: Asked): MenuItem[] {
  const rest = config.sort.filter(({ fieldId }) => fieldId !== field.id);
  const now = config.sort.find(({ fieldId }) => fieldId === field.id)?.direction;
  const isGrouped = config.group.some(({ fieldId }) => fieldId === field.id);
  const canSort = field.type !== 'button';
  // The server takes a field only as a whole, and this person doesn't have the whole of it.
  const why = field.incomplete ? t('It uses a field that you can\'t see, so you can\'t change it') : undefined;
  return [
    ...(actions ? [
      { label: t('Change field'), icon: 'pencil' as const, why, onSelect: actions.onChange }, { label: t('Change description'), icon: 'text' as const, why, onSelect: actions.onDescribe },
      ...(READ_ONLY_TYPES.has(field.type) ? [] : [{ label: t('Duplicate with values'), icon: 'copy' as const, why, onSelect: () => { actions.onDuplicate(true); } }]),
      { label: t('Duplicate without values'), icon: 'copy' as const, why, onSelect: () => { actions.onDuplicate(false); } },
      { label: t('Insert to the left'), icon: 'plus' as const, line: true, why: isPrimary ? t('The field that names the records always comes first') : undefined, onSelect: () => {
        actions.onInsert('left'); } },
      { label: t('Insert to the right'), icon: 'plus' as const, onSelect: () => { actions.onInsert('right'); } },
      ...linkingItems(table, field, actions.onLinking),
    ] : []),
    ...(canSort ? [
      { label: t('Sort up'), icon: 'arrowUp' as const, line: actions !== null, onSelect: () => { change({ sort: [{ fieldId: field.id, direction: 'asc' }, ...rest] }); } },
      { label: t('Sort down'), icon: 'arrowDown' as const, onSelect: () => { change({ sort: [{ fieldId: field.id, direction: 'desc' }, ...rest] }); } },
    ] : []),
    ...(now ? [{ label: t('Don\'t sort by it'), icon: 'cross' as const, onSelect: () => { change({ sort: rest }); } }] : []),
    ...(isGrouped ? [{ label: t('Don\'t group by it'), icon: 'cross' as const, line: true, onSelect: () => { change({ group: config.group.filter(({ fieldId }) => fieldId !== field.id) }); } }]
      : canSort ? [{ label: t('Group by it'), icon: 'group' as const, line: true, why: config.group.length >= 3 ? t('At most three levels') : undefined, onSelect: () => { change({
        group: [...config.group, { fieldId: field.id, direction: 'asc' }] }); } }] : []),
    { label: t('Summary'), icon: 'sum', line: true, onSelect: onSummary }, { label: t('Width'), icon: 'expand', onSelect: onWidth },
    { label: t('Show dependencies'), icon: 'branch', onSelect: onDependencies },
    { label: t('Hide'), icon: 'eyeOff', why: isPrimary ? t('The field that names the records is always shown') : undefined, onSelect: () => { change({
      fields: changedFields(table, config.fields, [field.id], { hidden: true }) }); } },
    ...(actions ? [{ label: t('Delete field'), icon: 'trash' as const, danger: true, why: isPrimary ? t('The field that names the records can\'t be deleted') : whyKept(table, field.id),
      onSelect: actions.onDelete }] : []),
  ];
}
