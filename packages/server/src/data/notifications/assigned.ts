import type { Cause, Field, Id, StoredCell, StoredRecord } from '@sharetable/shared';
import type { RecordChange, Stage } from '../memory/stage.ts';
import { chosenBy, effective, hears } from './levels.ts';
import { Audience, tell } from './tell.ts';
import type { GatesNow } from './tell.ts';

type UserId = Id<'user'>;
export const peopleIn = (cell: StoredCell | undefined): UserId[] => [cell ?? []].flat() as UserId[];
/** A row from before the option existed has none, and the default is to tell. */
const tells = (field: Field): boolean => (field.type === 'singleUser' || field.type === 'multiUser') && field.options.notify !== false;

/**
 * Tells people whom somebody else has put into a field for people. Called for every transaction with records, so a change without such a field
 * costs nothing, and a request with many records reads levels once and each person's rights once.
 */
export function tellAssigned(stage: Stage, changes: readonly RecordChange[], cause: Cause, gatesNow: GatesNow | undefined): void {
  // Somebody whom a sync brings along has been told in the other base, if they work there.
  if (!gatesNow || cause.via === 'clock' || cause.via === 'sync') return;
  const fields = new Map<Id<'table'>, Field[]>();
  const added: { userId: UserId; record: StoredRecord; fieldId: Id<'field'> }[] = [];
  for (const { kind, tableId, before, after, fieldIds } of changes) {
    // Coming back from the trash puts nobody in anew.
    if (kind !== 'created' && kind !== 'updated') continue;
    let telling = fields.get(tableId);
    if (!telling) fields.set(tableId, telling = (stage.schema.tables.get(tableId)?.fields ?? []).filter(tells));
    for (const { id: fieldId } of telling) {
      if (!fieldIds.has(fieldId)) continue;
      const there = new Set(peopleIn(before?.cells[fieldId]));
      for (const userId of peopleIn(after.cells[fieldId])) if (!there.has(userId) && userId !== cause.userId) added.push({ userId, record: after, fieldId });
    }
  }
  if (added.length === 0) return;
  const chosen = chosenBy(stage.db, stage.schema.id, new Set(added.map(({ userId }) => userId)), new Set(added.map(({ record }) => record.id)));
  const audience = new Audience(stage, gatesNow);
  for (const { userId, record, fieldId } of added) {
    if (hears(effective(chosen(userId, record.id)), 'assigned', false) && audience.sees(userId, record, fieldId)) tell(stage, cause, { userId, record, reason: 'assigned', fieldId });
  }
}
