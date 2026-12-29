import type { Id, StoredRecord, TableAccess } from '@toastable/shared';
import { compileFilter } from '../filter/compile.ts';
import type { Reading } from '../memory/stage.ts';

type Condition = NonNullable<TableAccess['doorShowing']>[number];
/** Which fields "show only if" leaves out for a record. It is about looks, so it reads full values and there is no current user (decision 036). */
export function hiddenBy(stage: Pick<Reading, 'context' | 'nowMs'>, conditions: readonly Condition[]): (record: StoredRecord) => Id<'field'>[] {
  const context = { ...stage.context, userId: null, usersInMyGroups: new Set<Id<'user'>>(), nowMs: stage.nowMs };
  const all = conditions.map(({ fieldId, filter }) => ({ fieldId, shows: filter ? compileFilter(filter, context) : () => false }));
  return (record) => [...new Set(all.filter(({ shows }) => !shows(record)).map(({ fieldId }) => fieldId))];
}
