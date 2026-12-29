import { pageConfigSchema } from '@toastable/shared';
import type { FormConfig, Id } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import { VIEW, viewFrom } from '../structure/storedViews.ts';

export type FormId = Id<'view'> | Id<'page'>;
/** A form where it is kept: as a view of a table, or as a page of an interface. */
export interface FormPlace {
  id: FormId; baseId: Id<'base'>; tableId: Id<'table'>; form: FormConfig;
  /** null: a view. */ interfaceId: Id<'interface'> | null;
  /** Of a personal view. */ ownerId: Id<'user'> | null;
}
export const isPageId = (id: FormId): id is Id<'page'> => id.startsWith('pag');

/** null: no such form, it is in the trash, it can't be read, or it is a page that nobody published. Who may see it is not asked here. */
export const findForm = (db: Database, id: FormId, draft = false): FormPlace | null => (isPageId(id) ? pageForm(db, id, draft) : viewForm(db, id));

function viewForm(db: Database, id: Id<'view'>): FormPlace | null {
  const row = prepared(db, `${VIEW} WHERE id = ? AND deleted_at IS NULL`).get(id);
  const view = row && viewFrom(row);
  if (!view || view.config?.type !== 'form') return null;
  const baseId = prepared(db, 'SELECT base_id FROM tables WHERE id = ? AND deleted_at IS NULL').get(view.tableId)?.['base_id'] as Id<'base'> | undefined;
  return baseId ? { id, baseId, tableId: view.tableId, form: formOf(view.config), interfaceId: null, ownerId: view.ownerId } : null;
}
function pageForm(db: Database, id: Id<'page'>, draft: boolean): FormPlace | null {
  const row = prepared(db, `SELECT p.draft, p.published, p.interface_id, i.base_id FROM pages p JOIN interfaces i ON i.id = p.interface_id
    WHERE p.id = ? AND p.deleted_at IS NULL AND i.deleted_at IS NULL`).get(id);
  const stored = row?.[draft ? 'draft' : 'published'];
  if (!row || typeof stored !== 'string') return null;
  const config = pageConfigSchema.safeParse(JSON.parse(stored));
  if (!config.success || config.data.type !== 'form') return null;
  const baseId = row['base_id'] as Id<'base'>;
  // A page only reaches tables of its own base.
  if (prepared(db, 'SELECT 1 FROM tables WHERE id = ? AND base_id = ? AND deleted_at IS NULL').get(config.data.tableId, baseId) === undefined) return null;
  return { id, baseId, tableId: config.data.tableId, form: formOf(config.data), interfaceId: row['interface_id'] as Id<'interface'>, ownerId: null };
}
/** Only what makes the form, so that a copy doesn't differ because of something else on the page. */
const formOf = ({ title, intro, thanks, sendLabel, again, mayPrefill, look, fields }: FormConfig): FormConfig => ({ title, intro, thanks, sendLabel, again, mayPrefill, ...(look ? { look } : {}), fields });
