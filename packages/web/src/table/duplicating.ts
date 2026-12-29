import { list, READ_ONLY_TYPES, t, tCount } from '@toastable/shared';
import type { TableDescription } from '@toastable/shared';
import { isBehindPage } from '../api/door.ts';
import { isByLink } from '../api/linkDoor.ts';

/** More than this at once would take minutes. */
const MOST = 1000;
/** On a page every field it shows has to be theirs to fill in: half a copy would look like a whole one, and nobody could open the table to fill in the rest. The server has the last word. */
export const mayDuplicate = ({ permissions, fields }: Pick<TableDescription, 'permissions' | 'fields'>, baseId: string): boolean =>
  !isByLink(baseId) && permissions.includes('record.create') && (!isBehindPage(baseId) || fields.every(({ type, access }) => READ_ONLY_TYPES.has(type) || access === 'editable'));

export function needFew(ids: readonly string[]): void {
  if (ids.length > MOST) throw new Error(t('At most {count} records at once. Choose fewer.', { count: MOST }));
}
/** What happened, also what did not come along. */
export function saidOfCopies({ fields }: Pick<TableDescription, 'fields'>, count: number, leftOut: readonly string[]): string {
  const done = tCount(count, '{count} record duplicated', '{count} records duplicated');
  const names = fields.filter(({ id }) => leftOut.includes(id)).map(({ name }) => name);
  if (names.length === 0) return done;
  return `${done}. ${t('Not everything in {fields} came along. What can only be linked once, for example, stays with the original.', { fields: list(names) })}`;
}
