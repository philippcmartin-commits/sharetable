import type { CellChange, Field, Id, RecordEvent, StoredCell, StoredRecord } from '@sharetable/shared';
import { lastNameOf } from '../../data/automations/eventDetails.ts';
import type { WaitingEvent } from '../../data/automations/waiting.ts';
import { cellOf } from '../../data/cells/context.ts';
import type { Reading } from '../../data/memory/stage.ts';

/** A record at one moment. Everything that decides about a start reads it from here, never the live record. */
export interface Moment {
  tableId: Id<'table'>; id: Id<'record'>; atMs: number;
  cell(field: Field): StoredCell; linkName(id: Id<'record'>): string;
}

/** Right after the change. An event has every cell under its field, also created, modified and number. */
export const momentAfter = (event: WaitingEvent): Moment => ({
  tableId: event.tableId, id: event.recordId, atMs: Date.parse(event.at),
  cell: (field) => event.after[field.id] ?? null, linkName: (id) => event.linkNames[id] ?? '',
});

/** Right before the change. The event has no names of linked records that went to the trash, so those are looked up. */
export function momentBefore(stage: Reading, event: WaitingEvent): Moment {
  const cells = { ...event.after };
  for (const [id, change] of Object.entries(event.changes) as [Id<'field'>, CellChange][]) cells[id] = valueBefore(change, event.after[id] ?? null);
  return { ...momentAfter(event), cell: (field) => cells[field.id] ?? null, linkName: (id) => event.linkNames[id] ?? lastNameOf(stage, id) };
}
function valueBefore(change: CellChange, after: StoredCell): StoredCell {
  if ('from' in change) return change.from;
  if ('tooLong' in change) return null;
  const added = new Set(change.added);
  return [...((after ?? []) as Id<'record'>[]).filter((id) => !added.has(id)), ...change.removed];
}
/** false: the value before was too long to be kept, so nobody can say what it was. */
export const isKnownBefore = ({ changes }: Pick<RecordEvent, 'changes'>, fieldId: Id<'field'>): boolean => !('tooLong' in (changes[fieldId] ?? {}));

/** Now. Only where no event says it: when members are filled in, and when only the time went on. */
export const momentNow = (stage: Reading, record: StoredRecord, atMs: number): Moment => ({
  tableId: record.tableId, id: record.id, atMs, cell: (field) => cellOf(record, field), linkName: (id) => stage.context.linkName(id),
});
