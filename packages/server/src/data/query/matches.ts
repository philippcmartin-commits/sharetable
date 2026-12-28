import type { FilterGroup, Id } from '@sharetable/shared';
import { compileFilter } from '../filter/compile.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';

/**
 * Whether a record matches one filter with full values, as access rules read them. For "why can this person see it" in the access service.
 * Never let a person choose the filter: the answer can be about something they can't see.
 */
export function recordMatches(store: RecordStore, recordId: Id<'record'>, filter: FilterGroup, eyes: { userId: Id<'user'>; usersInMyGroups: ReadonlySet<Id<'user'>> }): boolean {
  const tableId = prepared(store.db, 'SELECT table_id FROM records WHERE id = ? AND deleted_at IS NULL').get(recordId)?.['table_id'] as Id<'table'> | undefined;
  if (!tableId || !store.memory.baseOf(tableId)) return false;
  return store.read(tableId, (stage) => {
    const record = stage.record(tableId, recordId);
    return record !== undefined && compileFilter(filter, { ...stage.context, ...eyes, nowMs: stage.nowMs, guards: true })(record);
  });
}
