import { t } from '@toastable/shared';
import type { BaseDescription, TableDescription, ViewDescription } from '@toastable/shared';
import type { MenuItem } from '../parts/Menu.tsx';
import { say, tell } from '../parts/Toasts.tsx';
import { basePlace, goTo } from '../state/place.ts';
import { changeView, duplicateView, movePlace, readUses, removeView } from './actions.ts';
import type { Asking } from './asking.ts';
import { ImportDialog } from './importing.ts';
import { may, mayChangeView, mayPackBase, mayShareByLink, mayUseSnapshots } from './rights.ts';

type Ask = (asking: Asking) => void;

/** For the keyboard. With the pointer the entries can be dragged. */
export function moveItems<T extends string>(all: readonly { id: T }[], id: T, move: (id: T, before: T | null) => Promise<void>): MenuItem[] {
  const at = all.findIndex((one) => one.id === id);
  if (at < 0 || all.length < 2) return [];
  const item = (label: string, icon: 'arrowUp' | 'arrowDown', why: string | undefined, before: T | null): MenuItem => ({ label, icon, why, onSelect: () => { tell(move(id, before)); } });
  return [
    item(t('Move up'), 'arrowUp', at === 0 ? t('It is the first one') : undefined, all[at - 1]?.id ?? null),
    item(t('Move down'), 'arrowDown', at === all.length - 1 ? t('It is the last one') : undefined, all[at + 2]?.id ?? null),
  ];
}

export const newTableMenu = (base: BaseDescription, ask: Ask): MenuItem[] => [
  { label: t('Empty table'), icon: 'table', onSelect: () => { ask({ kind: 'newTable' }); } },
  ...(ImportDialog ? [{ label: t('From a CSV file'), icon: 'upload' as const, onSelect: () => { ask({ kind: 'import', table: null }); } }] : []),
  // The copy begins with the roles of this base, so it takes somebody who manages them.
  ...(may(base, 'schema.manage') && may(base, 'access.manage') ? [{ label: t('Sync from another base'), icon: 'fromElsewhere' as const, onSelect: () => { ask({ kind: 'newSync' }); } }] : []),
];
const exportItem = (table: TableDescription, view: ViewDescription | null, ask: Ask, why?: string): MenuItem[] => (may(table, 'export') ? [
  { label: t('Export as CSV'), icon: 'download', why, onSelect: () => { ask({ kind: 'export', table, view }); } },
] : []);
const importItem = (table: TableDescription, ask: Ask): MenuItem[] => (ImportDialog && may(table, 'record.create') ? [
  { label: t('Import a CSV file'), icon: 'upload', onSelect: () => { ask({ kind: 'import', table }); } },
] : []);
const syncsItem = (base: BaseDescription, table: TableDescription): MenuItem[] => (may(base, 'access.manage') ? [
  { label: t('Syncs of this table'), icon: 'repeat', onSelect: () => { goTo(basePlace(base.id, { part: 'syncs', tableId: table.id })); } },
] : []);
const shareItem = (base: BaseDescription, table: TableDescription | null, ask: Ask): MenuItem[] => (mayShareByLink(base) && (!table || may(table, 'record.read')) ? [
  { label: t('Share by link…'), icon: 'link', onSelect: () => { ask({ kind: 'shareByLink', table }); } },
] : []);
export const tableMenu = (base: BaseDescription, table: TableDescription, ask: Ask): MenuItem[] => (may(table, 'schema.manage') ? [
  { label: t('Change table'), icon: 'pencil', onSelect: () => { ask({ kind: 'table', table }); } },
  { label: t('New field'), icon: 'plus', onSelect: () => { ask({ kind: 'field', table, field: null }); } },
  ...(may(base, 'schema.manage') ? [{ label: t('Duplicate table'), icon: 'copy' as const, onSelect: () => { ask({ kind: 'duplicateTable', table }); } }] : []),
  ...(may(base, 'schema.manage') ? moveItems(base.tables, table.id, (id, before) => movePlace(base.id, id, before)) : []),
  ...importItem(table, ask),
  ...exportItem(table, null, ask),
  ...shareItem(base, table, ask),
  ...syncsItem(base, table),
  { label: t('Delete table'), icon: 'trash', danger: true, line: true, onSelect: () => { ask({ kind: 'deleteTable', table }); } },
] : [...importItem(table, ask), ...exportItem(table, null, ask), ...shareItem(base, table, ask), ...syncsItem(base, table)]);

/** The server refuses to save a view of which this person doesn't see everything, whatever they want to change. */
const WHY_NOT: Record<ViewDescription['state'], string | undefined> = {
  complete: undefined, partial: t('It uses a field that you can\'t see'), blocked: t('It uses a field that you can\'t see'), broken: t('Its settings can\'t be read any more'),
};
export function viewMenu(base: BaseDescription, table: TableDescription, view: ViewDescription, ask: Ask): MenuItem[] {
  const mayShare = may(table, 'view.manage');
  const mayChange = mayChangeView(table, view);
  const why = WHY_NOT[view.state];
  const isLast = !view.personal && table.views.filter(({ personal }) => !personal).length < 2;
  const lastWhy = isLast ? t('A table keeps at least one view for everyone') : undefined;
  const save = (changes: Parameters<typeof changeView>[3], done: string): void => { tell(changeView(base.id, table, view, changes).then(() => { say(done); })); };
  const remove = async (): Promise<void> => {
    const warnings = await readUses(base.id, view.id);
    if (warnings.length > 0) ask({ kind: 'deleteView', table, view, warnings }); else await removeView(base.id, table, view);
  };
  return [
    ...(mayChange ? [{ label: t('Rename'), icon: 'pencil' as const, why, onSelect: () => { ask({ kind: 'renameView', table, view }); } }] : []),
    ...(may(table, 'view.personal') ? [{ label: mayShare || view.personal ? t('Duplicate') : t('Duplicate for yourself'), icon: 'copy' as const, why, onSelect: () => {
      tell(duplicateView(base.id, table, view, mayShare)); } }] : []),
    ...(mayChange ? [{ label: view.locked ? t('Unlock') : t('Lock'), icon: 'lock' as const, why, onSelect: () => {
      save({ locked: !view.locked }, view.locked ? t('"{name}" can be changed again.', { name: view.name }) : t('"{name}" is locked.', { name: view.name })); } }] : []),
    ...(mayShare && view.personal ? [{ label: t('Share with everyone'), icon: 'people' as const, why, onSelect: () => {
      save({ personal: false }, t('Everyone who can open {table} sees "{name}" now.', { table: table.name, name: view.name })); } }] : []),
    ...(mayShare && !view.personal && may(table, 'view.personal') ? [{ label: t('Keep for yourself'), icon: 'person' as const, why: why ?? lastWhy, onSelect: () => {
      save({ personal: true }, t('Only you see "{name}" now.', { name: view.name })); } }] : []),
    ...(mayChange ? moveItems(table.views, view.id, (id, before) => movePlace(base.id, id, before)) : []),
    // Without a field that somebody can't see, its filter and order would say something else.
    ...(view.config?.type === 'form' ? [] : exportItem(table, view, ask, why)),
    ...(mayChange ? [{ label: t('Delete'), icon: 'trash' as const, danger: true, line: true, why: lastWhy, onSelect: () => { tell(remove()); } }] : []),
  ];
}
export const baseMenu = (base: BaseDescription, ask: Ask, mayMakeBase: boolean): MenuItem[] => [
  ...(may(base, 'base.manage') ? [{ label: t('Name and time zone'), icon: 'pencil', onSelect: () => { ask({ kind: 'base' }); } } as const,
    { label: t('Colour and logo'), icon: 'palette', onSelect: () => { ask({ kind: 'baseLook' }); } } as const] : []),
  ...shareItem(base, null, ask),
  ...(base.arrived && mayUseSnapshots(base) ? [{ label: t('What came along'), icon: 'checkbox', onSelect: () => { goTo(basePlace(base.id, { part: 'arrival' })); } } as const] : []),
  ...(mayMakeBase && mayUseSnapshots(base) ? [{ label: t('Duplicate base'), icon: 'copy', onSelect: () => { ask({ kind: 'duplicateBase' }); } } as const] : []),
  ...(mayPackBase(base) ? [{ label: t('Download as a ZIP file'), icon: 'download', onSelect: () => { ask({ kind: 'baseAsFile' }); } } as const] : []),
  ...(may(base, 'access.manage') ? [{ label: t('Move to trash'), icon: 'trash', danger: true, line: true, onSelect: () => { ask({ kind: 'deleteBase' }); } } as const] : []),
];
