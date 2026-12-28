import { t } from '@sharetable/shared';
import type { TrashItem } from '@sharetable/shared';

export type TrashKind = TrashItem['kind'] | 'all';

export const TRASH_KINDS: readonly { value: TrashKind; label: string }[] = [
  { value: 'all', label: t('Everything') },
  { value: 'table', label: t('Tables') },
  { value: 'field', label: t('Fields') },
  { value: 'view', label: t('Views') },
  { value: 'record', label: t('Records') },
  { value: 'automation', label: t('Automations') },
  { value: 'interface', label: t('Interfaces') },
  { value: 'page', label: t('Pages') },
  { value: 'extensionPlace', label: t('Extensions') },
];

/** The table name to show for an item, even when the table itself is in the trash. */
export function tableNameOf(item: TrashItem, names: ReadonlyMap<string, string>): string {
  if (item.tableId === null) return '';
  return names.get(item.tableId) ?? (item.kind === 'table' ? item.name : t('Unknown table'));
}

/** Newest deleted first, then filtered by kind and part of the table name. */
export function filterTrash(
  items: readonly TrashItem[], kind: TrashKind, table: string, nameOfTable: (item: TrashItem) => string,
): TrashItem[] {
  const wanted = table.trim().toLowerCase();
  return [...items]
    .sort((a, b) => Date.parse(b.deletedAt) - Date.parse(a.deletedAt))
    .filter((item) => (kind === 'all' || item.kind === kind) && (!wanted || nameOfTable(item).toLowerCase().includes(wanted)));
}
