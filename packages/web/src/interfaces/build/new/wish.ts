import { t } from '@toastable/shared';
import type { BaseDescription, Id, PageConfig, PageSummary, UsableExtension } from '@toastable/shared';
import { NOTHING_CHOSEN, suggestUse } from '../../../extensions/choosing/chosen.ts';
import { freeName } from '../../../structure/freeName.ts';
import { suggestPage, viewsFor } from './suggest.ts';
import type { SuggestedType } from './suggest.ts';

/** `empty`: a dashboard with nothing on it. */
export type WishKind = SuggestedType | 'extension' | 'empty';
/** What somebody answered. `name`: null as long as they didn't write one, and then it follows the rest. */
export interface PageWish { kind: WishKind; /** Which one draws the page. */ extension: UsableExtension | null; tableId: Id<'table'> | null; viewId: Id<'view'> | null; name: string | null }
type Base = Pick<BaseDescription, 'tables' | 'timeZone'>;
export const firstWish = (base: Base, /** The table that was open before. */ open: string | null = null): PageWish => ({ kind: base.tables.length > 0 ? 'list' : 'overview',
  tableId: (base.tables.find(({ id }) => id === open) ?? base.tables[0])?.id ?? null, viewId: null, name: null, extension: null });

export function nameFor({ kind, tableId, extension }: PageWish, base: Base, taken: readonly string[]): string {
  const table = base.tables.find(({ id }) => id === tableId)?.name ?? t('Records');
  const name = { list: table, record: t('One of {table}', { table }), dashboard: t('{table} in numbers', { table }), form: t('Send in {table}', { table }), overview: t('Start|name of a page'),
    extension: extension?.name ?? t('Extension'), empty: t('Page') }[kind];
  return freeName(name, taken);
}
/** null: the table is gone. */
export function pageFor(wish: PageWish, base: Base, pages: readonly PageSummary[]): { name: string; draft: PageConfig } | null {
  const table = base.tables.find(({ id }) => id === wish.tableId) ?? null;
  const views = table ? viewsFor(table) : [];
  const name = wish.name?.trim() || nameFor(wish, base, pages.map((page) => page.name));
  if (wish.kind === 'extension') return { name, draft: { type: 'extension', description: '', ...(wish.extension ? suggestUse(wish.extension.id, wish.extension.newest, wish.extension.manifest, base) : NOTHING_CHOSEN) } };
  if (wish.kind === 'empty') return { name, draft: { type: 'dashboard', description: '', items: [] } };
  const draft = suggestPage({ kind: wish.kind, table, view: views.find(({ id }) => id === wish.viewId) ?? views[0] ?? null }, name, base, pages);
  return draft && { name, draft };
}
