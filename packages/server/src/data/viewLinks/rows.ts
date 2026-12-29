import type { Id, NamedUser } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';

/** `approved`: fingerprint of the page as it was published when somebody who may share it said yes to it. */
export interface LinkedPage { pageId: Id<'page'>; extension: boolean; approved: string }
export interface StoredViewLink {
  id: Id<'viewLink'>; interfaceId: Id<'interface'>; name: string; passwordHash: string | null; expiresAt: string | null; isOn: boolean; isTrial: boolean; opened: number;
  /** As it was made. Whether it counts now is up to the access service, which also asks the installation. */ mayChange: boolean; mayDelete: boolean;
  /** Whose rights keep it open. */ keeperId: Id<'user'>; /** null: the account is gone. */ keptBy: NamedUser | null; createdAt: string; pages: LinkedPage[];
}
const LINK = `SELECT l.id, l.interface_id, l.name, l.password_hash, l.expires_at, l.is_on, l.is_trial, l.may_change, l.may_delete, l.opened, l.kept_by, l.created_at, u.name AS keeper, u.status
  FROM view_links l LEFT JOIN users u ON u.id = l.kept_by`;
function linkFrom(db: Database, row: Row): StoredViewLink {
  const id = row['id'] as Id<'viewLink'>;
  const keeperId = row['kept_by'] as Id<'user'>;
  return {
    id, interfaceId: row['interface_id'] as Id<'interface'>, name: String(row['name']), passwordHash: row['password_hash'] as string | null, expiresAt: row['expires_at'] as string | null,
    isOn: row['is_on'] === 1, isTrial: row['is_trial'] === 1, mayChange: row['may_change'] === 1, mayDelete: row['may_delete'] === 1, opened: Number(row['opened']), createdAt: String(row['created_at']),
    keeperId, keptBy: row['status'] === 'removed' || row['keeper'] === null ? null : { id: keeperId, name: String(row['keeper']) },
    pages: prepared(db, 'SELECT page_id, extension, approved FROM view_link_pages WHERE link_id = ? ORDER BY page_id').all(id)
      .map((page) => ({ pageId: page['page_id'] as Id<'page'>, extension: page['extension'] === 1, approved: String(page['approved']) })),
  };
}
/** Without trials. */
export const linksOf = (db: Database, interfaceId: Id<'interface'>): StoredViewLink[] =>
  prepared(db, `${LINK} WHERE l.interface_id = ? AND l.is_trial = 0 ORDER BY l.created_at, l.id`).all(interfaceId).map((row) => linkFrom(db, row));
function one(db: Database, where: string, value: string): StoredViewLink | null {
  const row = prepared(db, `${LINK} WHERE ${where} = ?`).get(value);
  return row ? linkFrom(db, row) : null;
}
export const linkBySecret = (db: Database, secretHash: string): StoredViewLink | null => one(db, 'l.secret_hash', secretHash);
export const linkById = (db: Database, id: Id<'viewLink'>): StoredViewLink | null => one(db, 'l.id', id);

type NewLink = Pick<StoredViewLink, 'id' | 'interfaceId' | 'name' | 'passwordHash' | 'expiresAt' | 'isTrial' | 'keeperId' | 'createdAt' | 'pages' | 'mayChange' | 'mayDelete'> & { secretHash: string };
export function addLink(db: Database, { pages, ...link }: NewLink): void {
  prepared(db, 'INSERT INTO view_links (id, interface_id, name, secret_hash, password_hash, expires_at, is_trial, may_change, may_delete, kept_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(link.id, link.interfaceId, link.name, link.secretHash, link.passwordHash, link.expiresAt, Number(link.isTrial), Number(link.mayChange), Number(link.mayDelete), link.keeperId, link.createdAt);
  setPages(db, link.id, pages);
}
/** `pages`: those that somebody has just said yes to. null: all as it is. */
export function changeLink(db: Database, link: Pick<StoredViewLink, 'id' | 'name' | 'passwordHash' | 'expiresAt' | 'isOn' | 'keeperId' | 'mayChange' | 'mayDelete'>, pages: readonly LinkedPage[] | null): void {
  prepared(db, 'UPDATE view_links SET name = ?, password_hash = ?, expires_at = ?, is_on = ?, may_change = ?, may_delete = ?, kept_by = ? WHERE id = ?')
    .run(link.name, link.passwordHash, link.expiresAt, Number(link.isOn), Number(link.mayChange), Number(link.mayDelete), link.keeperId, link.id);
  if (pages) setPages(db, link.id, pages);
}
function setPages(db: Database, id: Id<'viewLink'>, pages: readonly LinkedPage[]): void {
  prepared(db, 'DELETE FROM view_link_pages WHERE link_id = ?').run(id);
  for (const page of pages) prepared(db, 'INSERT INTO view_link_pages (link_id, page_id, extension, approved) VALUES (?, ?, ?, ?)').run(id, page.pageId, page.extension ? 1 : 0, page.approved);
}
/** Whoever tries out a link only looks, whatever the link will allow. */
export function onlyLooks(db: Database, id: Id<'viewLink'>): void { prepared(db, 'UPDATE view_links SET may_change = 0, may_delete = 0 WHERE id = ?').run(id); }
/** Switches off all of an interface, or those with one page. Somebody who may share it can switch them on again. */
export function closeViewLinks(db: Database, interfaceId: Id<'interface'>, only: Id<'page'> | null): void {
  prepared(db, 'UPDATE view_links SET is_on = 0 WHERE interface_id = ?1 AND (?2 IS NULL OR id IN (SELECT link_id FROM view_link_pages WHERE page_id = ?2))').run(interfaceId, only);
}
export function deleteLink(db: Database, id: Id<'viewLink'>): void { prepared(db, 'DELETE FROM view_links WHERE id = ?').run(id); }
/** Trials that are over, and the one that this person had here before. */
export function deleteTrials(db: Database, keeperId: Id<'user'>, interfaceId: Id<'interface'>, now: string): void {
  prepared(db, 'DELETE FROM view_links WHERE is_trial = 1 AND (expires_at <= ? OR (kept_by = ? AND interface_id = ?))').run(now, keeperId, interfaceId);
}
export function countOpening(db: Database, id: Id<'viewLink'>): void { prepared(db, 'UPDATE view_links SET opened = opened + 1 WHERE id = ? AND is_trial = 0').run(id); }
/** Its time. */
export const isOver = (expiresAt: string | null, nowMs: number): boolean => expiresAt !== null && Date.parse(expiresAt) <= nowMs;
/** Whether access rules single out somebody in one of these tables. What is for everyone doesn't count. */
export const hasRulesForSome = (db: Database, tableIds: readonly Id<'table'>[]): boolean =>
  prepared(db, `SELECT 1 FROM record_rules WHERE principal_type <> 'everyone' AND table_id IN (SELECT value FROM json_each(?1))
    UNION ALL SELECT 1 FROM field_rules r JOIN fields f ON f.id = r.field_id WHERE r.principal_type <> 'everyone' AND f.table_id IN (SELECT value FROM json_each(?1)) LIMIT 1`).get(JSON.stringify(tableIds)) !== undefined;
