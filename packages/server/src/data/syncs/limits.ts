import { AppError, GOING_BACK, phrase, READ_ONLY_TYPES } from '@sharetable/shared';
import type { Cause, Field, Id, Said, SyncHow } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordChange, Stage } from '../memory/stage.ts';

/** What a sync doesn't allow in its copy, whoever asks, Owners too. It holds while the sync rests as well: otherwise it would undo the change once it goes on. */
export interface SyncLimits {
  syncId: Id<'sync'>; mayCreate: boolean; mayDelete: boolean; mayAddOptions: boolean;
  /** Its fields. true: changes go back to the source. */ fields: ReadonlyMap<Id<'field'>, boolean>;
}
/** null: this table is no copy. */
export function limitsOf(db: Database, tableId: Id<'table'>): SyncLimits | null {
  const row = prepared(db, 'SELECT id, may_create, may_delete, may_add_options FROM syncs WHERE table_id = ?').get(tableId);
  if (!row) return null;
  const fields = prepared(db, 'SELECT field_id, how, goes_back FROM sync_fields WHERE sync_id = ?').all(String(row['id']));
  return {
    syncId: row['id'] as Id<'sync'>, mayCreate: row['may_create'] === 1, mayDelete: row['may_delete'] === 1, mayAddOptions: row['may_add_options'] === 1,
    fields: new Map(fields.map((field) => [field['field_id'] as Id<'field'>, field['goes_back'] === 1 && GOING_BACK.has(field['how'] as SyncHow)])),
  };
}

const refuse = (why: Said): AppError => new AppError('notAllowed', why);
/**
 * The last word for every change of records, whatever door it came through. Only the sync itself may do the rest. A link has two ends, and both sides of it change
 * together: if one of them goes back, or belongs to the sync that is at work, the other may follow.
 */
export function checkSynced(stage: Stage, changes: readonly RecordChange[], cause: Cause): void {
  const limits = new Map<Id<'table'>, SyncLimits | null>();
  const limitsFor = (tableId: Id<'table'>): SyncLimits | null => {
    if (!limits.has(tableId)) limits.set(tableId, limitsOf(stage.db, tableId));
    return limits.get(tableId) ?? null;
  };
  const mayFollow = (field: Field | undefined): boolean => {
    const reverse = field?.type === 'link' && field.options.reverseFieldId ? stage.schema.fields.get(field.options.reverseFieldId) : undefined;
    const other = reverse && limitsFor(reverse.tableId);
    return !!other && other.fields.has(reverse.id) && (other.syncId === cause.sync?.syncId || other.fields.get(reverse.id) === true);
  };
  for (const { tableId, id, kind } of changes) {
    const limit = limitsFor(tableId);
    if (!limit || limit.syncId === cause.sync?.syncId) continue;
    if (kind === 'created' && !limit.mayCreate) throw refuse(phrase('This table is the copy of a table in another base, and the sync does not take new records from here'));
    if (kind === 'deleted' && !limit.mayDelete) throw refuse(phrase('This table is the copy of a table in another base, and the sync does not let records be deleted here'));
    if (kind === 'restored' && !limit.mayDelete) throw refuse(phrase('This table is the copy of a table in another base, and the sync decides itself which records come back'));
    for (const fieldId of stage.editedFields(id)) {
      const field = stage.schema.fields.get(fieldId);
      if (limit.fields.get(fieldId) === false && !mayFollow(field)) {
        throw refuse(phrase('This table is the copy of a table in another base, and the sync takes no changes of the field "{name}" from here', { name: field?.name ?? '' }));
      }
    }
  }
}

/** Another type or other options come from the source. The only thing people may do here is add an option, if the sync takes it along. */
export function needOwnType(db: Database, before: Field, after: Field): void {
  const limit = limitsOf(db, before.tableId);
  const goesBack = limit?.fields.get(before.id);
  if (!limit || goesBack === undefined || JSON.stringify([before.type, before.options]) === JSON.stringify([after.type, after.options])) return;
  if (goesBack && limit.mayAddOptions && onlyAdds(before, after)) return;
  throw refuse(phrase('This table is the copy of a table in another base, and the sync decides about the type and the options of this field. Change them there'));
}
/** Options that come with the values of records, for example from a CSV file. */
export function needMayAddOptions(db: Database, field: Field): void {
  const limit = limitsOf(db, field.tableId);
  if (limit?.fields.has(field.id) && !(limit.mayAddOptions && limit.fields.get(field.id))) throw refuse(phrase('This table is the copy of a table in another base, and the sync takes no new options from here'));
}
export function needNotSynced(db: Database, fields: readonly Field[]): void {
  for (const field of fields) if (limitsOf(db, field.tableId)?.fields.has(field.id)) throw refuse(phrase('This table is the copy of a table in another base, and the sync needs this field. Take it out of the sync first'));
}
function onlyAdds(before: Field, after: Field): boolean {
  if ((before.type !== 'singleSelect' && before.type !== 'multiSelect') || after.type !== before.type) return false;
  const now = new Map(after.options.options.map((option) => [option.id, JSON.stringify(option)]));
  return before.options.options.every((option) => now.get(option.id) === JSON.stringify(option));
}
/** For whoever fills in fields by a plan of their own instead of the rights of a person. */
export const isTakenAway = (limits: SyncLimits | null, { id, type }: Field): boolean => limits?.fields.get(id) === false && !READ_ONLY_TYPES.has(type);
