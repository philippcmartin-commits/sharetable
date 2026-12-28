import { tCount } from '@sharetable/shared';
import type { Id, RestoreAnswer, TrashItem } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';
import { missing } from '../structure/request.ts';
import type { Builder } from '../structure/request.ts';
import { pagesLeftOut } from '../viewLinks/approvals.ts';
import { closeViewLinks } from '../viewLinks/rows.ts';
import { leftOutNow } from '../viewLinks/warnings.ts';
import { publishRefusal } from './rights.ts';
import type { PageRequest } from './building.ts';
import type { Named } from '../opening.ts';
import { closeUnlessMay, hidePage } from './publish.ts';
import { readConfig, storedPages } from './stored.ts';

const INTERFACES = 'SELECT id, name, deleted_at FROM interfaces WHERE base_id = ? AND deleted_at IS NOT NULL';
/** A page whose interface is in the trash comes back with it, so only pages of the others are listed. */
const PAGES = `SELECT p.id, p.name, p.deleted_at, p.interface_id FROM pages p JOIN interfaces i ON i.id = p.interface_id WHERE i.base_id = ? AND i.deleted_at IS NULL AND p.deleted_at IS NOT NULL`;
const interfaceOf = (row: Row) => ({ level: 'interface', id: row['interface_id'] as Id<'interface'> }) as const;
const item = (kind: 'interface' | 'page') => (row: Row): TrashItem => ({ id: String(row['id']), kind, name: String(row['name']), tableId: null, deletedAt: String(row['deleted_at']) });

/** What this person could bring back. */
export const trashedPages = (db: Database, builder: Builder, baseId: Id<'base'>): TrashItem[][] => [
  prepared(db, INTERFACES).all(baseId).filter((row) => builder.mayInTrash('interface.edit', { level: 'interface', id: row['id'] as Id<'interface'> })).map(item('interface')),
  prepared(db, PAGES).all(baseId).filter((row) => builder.may('interface.edit', interfaceOf(row))).map(item('page')),
];

type Restoring = Pick<PageRequest, 'store' | 'baseId'> & { builder: Builder; named: Named };
export function restoreInterface({ store, baseId, builder, named }: Restoring, id: Id<'interface'>): RestoreAnswer {
  const row = prepared(store.db, `${INTERFACES} AND id = ?`).get(baseId, id);
  if (!row || !builder.mayInTrash('interface.edit', { level: 'interface', id })) throw missing();
  return inTransaction(store.db, () => store.opening.watch(baseId, named, () => {
    prepared(store.db, 'UPDATE interfaces SET deleted_at = NULL WHERE id = ?').run(id);
    return { name: String(row['name']), emptiedLinks: [], warnings: closeForeign({ store, baseId, builder }, id, null) };
  }));
}
export function restorePage({ store, baseId, builder, named }: Restoring, id: Id<'page'>): RestoreAnswer {
  const row = prepared(store.db, `${PAGES} AND p.id = ?`).get(baseId, id);
  if (!row || !builder.may('interface.edit', interfaceOf(row))) throw missing();
  return inTransaction(store.db, () => store.opening.watch(baseId, named, () => {
    prepared(store.db, 'UPDATE pages SET deleted_at = NULL WHERE id = ?').run(id);
    return { name: String(row['name']), emptiedLinks: [], warnings: closeForeign({ store, baseId, builder }, interfaceOf(row).id, id) };
  }));
}
/** Bringing a page back shows it to its readers again, which is publishing it. What this person could not publish comes back as a draft only. */
function closeForeign({ store, baseId, builder }: Omit<Restoring, 'named'>, interfaceId: Id<'interface'>, only: Id<'page'> | null): string[] {
  const back = storedPages(store.db, interfaceId).filter(({ id, published }) => published !== null && (only === null || id === only));
  const closed = back.filter(({ published }) => { const page = readConfig(published); return !page || publishRefusal({ store, baseId, gate: builder.gate }, page) !== null; });
  for (const { id } of closed) hidePage(store.db, id);
  for (const { id, published } of back) { const page = readConfig(published); if (page?.type === 'form') closeUnlessMay({ store, gate: builder.gate }, id, page.tableId); }
  // And so is showing it to everybody with a link.
  if (!builder.may('interface.share', { level: 'interface', id: interfaceId })) closeViewLinks(store.db, interfaceId, only);
  const leftOut = leftOutNow(store, builder, pagesLeftOut(store, baseId, interfaceId, only));
  if (closed.length === 0) return leftOut;
  return [tCount(only ? 1 : closed.length, 'A page came back unpublished, because it shows or allows more than you have yourself', '{count} pages came back unpublished, because they show or allow more than you have yourself'), ...leftOut];
}
