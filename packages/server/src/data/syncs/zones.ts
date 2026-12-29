import { AppError, asksForZone, followsBase, isTime, phrase } from '@toastable/shared';
import type { Id, SyncZoneChoice, SyncZones } from '@toastable/shared';
import type { RecordStore } from '../records/store.ts';
import { updateField } from '../structure/updateField.ts';
import { isReadable } from '../structure/reach.ts';
import type { Holder } from './rights.ts';
import { placeFor } from './places.ts';
import type { End, Sync } from './rows.ts';

/** What nobody has said yet about the times of a sync. null: nothing is open, or this person sees none of the fields. */
export function zonesAsked({ db, memory }: RecordStore, { gate }: Holder, { source, copy, fields }: Sync): SyncZones | null {
  const [from, to] = [memory.schema(source.baseId), memory.schema(copy.baseId)];
  if (!from || !to) return null;
  const open = fields.flatMap(({ sourceId, copyId, zone }) => {
    const field = from.fields.get(sourceId);
    if (zone !== null || !field || !asksForZone(field, from.timeZone, to.timeZone)) return [];
    const [sourceFieldId, fieldId] = [isReadable(gate, from, sourceId) ? sourceId : null, isReadable(gate, to, copyId) ? copyId : null];
    return sourceFieldId || fieldId ? [{ sourceFieldId, fieldId }] : [];
  });
  if (open.length === 0) return null;
  return {
    source: placeFor(db, gate, source) ? from.timeZone : null, copy: placeFor(db, gate, copy) ? to.timeZone : null,
    mayWrite: gate.table(source.tableId).permissions.has('schema.manage'), fields: open,
  };
}
/** Before anything is changed. A field that got a zone of its own meanwhile keeps it, and nobody has to know. */
export function needZoned({ memory }: RecordStore, { baseId }: End, zones: readonly SyncZoneChoice[], chosen: ReadonlySet<Id<'field'>>): void {
  const schema = memory.schema(baseId);
  zones.forEach(({ fieldId }, index) => {
    const field = schema?.fields.get(fieldId);
    if (!chosen.has(fieldId) || !field || !isTime(field)) throw new AppError('invalidValue', phrase('A time zone can only be chosen for a field with a time that goes along'), { path: ['zones', index, 'fieldId'] });
  });
}
/** With the rights of whoever asks, by the same way as in the settings of the field. `isTrial`: only finds out whether that is possible. */
export function writeZones(store: RecordStore, holder: Holder, { baseId, tableId }: End, zones: readonly SyncZoneChoice[], isTrial: boolean): void {
  const context = { db: store.db, store, clock: () => store.nowMs };
  for (const { fieldId, timeZone, inSource } of zones) {
    const schema = store.memory.schema(baseId);
    const field = schema?.fields.get(fieldId);
    if (!inSource || !schema || !field || !followsBase(field)) continue;
    const options = { ...field.options, timeZone: timeZone === 'source' ? schema.timeZone : timeZone };
    const asked = { dryRun: isTrial, acceptLoss: false, open: [] };
    updateField(context, { ...holder, mayInTrash: () => false }, { baseId, tableId, fieldId }, { ...asked, field: { name: undefined, description: undefined, default: undefined, content: { type: field.type, options } } });
  }
}
