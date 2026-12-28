import { asksForUser } from '@sharetable/shared';
import type { FilterGroup, Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import { VIEW, viewFrom } from '../structure/storedViews.ts';

const EVERY_RECORD: FilterGroup = { match: 'all', items: [] };
/**
 * Which records are in a view, for triggers. null: none, because nothing may start with this view. It is gone, a form, belongs to one person,
 * or asks for the current user, whom automations don't have (decision 004).
 */
export function viewFilter(db: Database, tableId: Id<'table'>, viewId: Id<'view'>): FilterGroup | null {
  const row = prepared(db, `${VIEW} WHERE id = ? AND table_id = ? AND deleted_at IS NULL`).get(viewId, tableId);
  const view = row && viewFrom(row);
  if (!view?.config || view.config.type === 'form' || view.ownerId !== null) return null;
  const filter = view.config.filter ?? EVERY_RECORD;
  return asksForUser(filter) ? null : filter;
}
