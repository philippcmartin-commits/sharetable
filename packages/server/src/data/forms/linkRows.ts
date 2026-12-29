import type { Id, NamedUser } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';
import type { FormId } from './find.ts';

export interface StoredLink {
  id: Id<'formLink'>; formId: FormId; name: string; isOn: boolean; expiresAt: string | null; mostAnswers: number | null; answers: number;
  /** The copy as text. */ form: string; publishedAt: string; publishedBy: NamedUser | null;
}
const LINK = `SELECT l.id, l.form_id, l.name, l.is_on, l.expires_at, l.most_answers, l.answers, l.form, l.published_at, l.published_by, u.name AS publisher, u.status
  FROM form_links l LEFT JOIN users u ON u.id = l.published_by`;
/** Also forms in the trash: a link to one works again when it comes back. */
// no text
const FORMS = `(SELECT v.id, NULL AS interface_id, t.base_id, v.table_id, v.owner_id FROM views v JOIN tables t ON t.id = v.table_id
  UNION ALL SELECT p.id, p.interface_id, i.base_id, NULL, NULL FROM pages p JOIN interfaces i ON i.id = p.interface_id)`;

function linkFrom(row: Row): StoredLink {
  return {
    id: row['id'] as Id<'formLink'>, formId: row['form_id'] as FormId, name: String(row['name']), isOn: row['is_on'] === 1, expiresAt: row['expires_at'] as string | null,
    mostAnswers: row['most_answers'] === null ? null : Number(row['most_answers']), answers: Number(row['answers']), form: String(row['form']), publishedAt: String(row['published_at']),
    publishedBy: row['status'] === 'removed' || row['publisher'] === null ? null : { id: row['published_by'] as Id<'user'>, name: String(row['publisher']) },
  };
}
export const linksOf = (db: Database, baseId: Id<'base'>, formId: FormId | null): StoredLink[] =>
  prepared(db, `${LINK} JOIN ${FORMS} f ON f.id = l.form_id WHERE f.base_id = ?1 AND (?2 IS NULL OR l.form_id = ?2) ORDER BY l.created_at, l.id`).all(baseId, formId).map(linkFrom);
export function linkIn(db: Database, baseId: Id<'base'>, formId: FormId, id: Id<'formLink'>): StoredLink | null {
  return linksOf(db, baseId, formId).find((link) => link.id === id) ?? null;
}
export function linkBySecret(db: Database, secretHash: string): StoredLink | null {
  const row = prepared(db, `${LINK} WHERE l.secret_hash = ?`).get(secretHash);
  return row ? linkFrom(row) : null;
}
export function linkById(db: Database, id: Id<'formLink'>): StoredLink | null {
  const row = prepared(db, `${LINK} WHERE l.id = ?`).get(id);
  return row ? linkFrom(row) : null;
}
/** Whose it is, also while it is in the trash. null: not in this base. */
export function formIn(db: Database, baseId: Id<'base'>, formId: FormId): { ownerId: Id<'user'> | null } | null {
  const row = prepared(db, `SELECT f.owner_id FROM ${FORMS} f WHERE f.id = ? AND f.base_id = ?`).get(formId, baseId);
  return row ? { ownerId: row['owner_id'] as Id<'user'> | null } : null;
}

export function addLink(db: Database, link: { id: Id<'formLink'>; formId: FormId; form: string; secretHash: string; userId: Id<'user'>; now: string; name: string; expiresAt: string | null; mostAnswers: number | null }): void {
  prepared(db, `INSERT INTO form_links (id, form_id, form, published_at, secret_hash, published_by, created_at, name, is_on, expires_at, most_answers, answers)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 0)`).run(link.id, link.formId, link.form, link.now, link.secretHash, link.userId, link.now, link.name, link.expiresAt, link.mostAnswers);
}
export function changeLink(db: Database, link: Pick<StoredLink, 'id' | 'name' | 'isOn' | 'expiresAt' | 'mostAnswers'>): void {
  prepared(db, 'UPDATE form_links SET name = ?, is_on = ?, expires_at = ?, most_answers = ? WHERE id = ?').run(link.name, link.isOn ? 1 : 0, link.expiresAt, link.mostAnswers, link.id);
}
export function publishLinkAgain(db: Database, id: Id<'formLink'>, form: string, userId: Id<'user'>, now: string): void {
  prepared(db, 'UPDATE form_links SET form = ?, published_at = ?, published_by = ? WHERE id = ?').run(form, now, userId, id);
}
/** For a table, a form or a page that comes back by somebody who may not open a form to everyone: its links stay closed until somebody does who may. */
export function closeLinks(db: Database, id: Id<'table'> | FormId): void {
  prepared(db, `UPDATE form_links SET is_on = 0 WHERE form_id IN (SELECT id FROM views WHERE id = ?1 OR table_id = ?1
    UNION ALL SELECT id FROM pages WHERE id = ?1 OR json_extract(published, '$.tableId') = ?1)`).run(id);
}
export function deleteLink(db: Database, id: Id<'formLink'>): void { prepared(db, 'DELETE FROM form_links WHERE id = ?').run(id); }
/** Counts one more answer. false: it has all it may have. */
export const countAnswer = (db: Database, id: Id<'formLink'>): boolean =>
  Number(prepared(db, 'UPDATE form_links SET answers = answers + 1 WHERE id = ? AND (most_answers IS NULL OR answers < most_answers)').run(id).changes) === 1;
