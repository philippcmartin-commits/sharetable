import { COMPUTED_TYPES } from '@sharetable/shared';
import type { Cause, CellChange, EventKind, Field, Id, RecordEvent, StoredCell, StoredRecord, TriggerType } from '@sharetable/shared';
import { behaviourOf, cellOf, itemsOf } from '../cells/context.ts';
import { cellText } from '../cells/text.ts';
import { primaryOf } from '../memory/names.ts';
import { linkFieldsTo } from '../memory/schema.ts';
import type { ChangeKind, RecordChange, Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';

type NewEvent = Omit<RecordEvent, 'seq'>;
const KINDS: Record<ChangeKind, EventKind> = { created: 'recordCreated', updated: 'recordUpdated', deleted: 'recordDeleted', restored: 'recordRestored' };

/** One event per changed record, then one for each record that only shows a new name of a linked one, then the signals. `changes` are the real changes. */
export function eventsFor(stage: Stage, changes: readonly RecordChange[], cause: Cause): NewEvent[] {
  const renamed = recordsShowingNewNames(stage, changes);
  if (changes.length === 0 && stage.signals.length === 0) return [];
  const isAwaited = awaited(stage);
  const event = (kind: EventKind, record: StoredRecord, fields: RecordEvent['changes'], subject = stage.subjects.get(record.id) ?? null): NewEvent => {
    const full = isAwaited(record.tableId, kind);
    return {
      at: stage.now, kind, baseId: stage.schema.id, tableId: record.tableId, recordId: record.id, revision: record.revision, changes: fields,
      after: full ? allCells(stage, record) : null, linkNames: full ? linkNames(stage, record, fields) : null, subject, cause,
    };
  };
  return [
    ...changes.map((change) => event(KINDS[change.kind], change.after, differences(stage, change))),
    ...renamed.map((record) => event('linkedNameChanged', record, {})),
    ...stage.signals.flatMap(({ kind, tableId, recordId, subject }) => { const record = stage.record(tableId, recordId); return record ? [event(kind, record, {}, subject)] : []; }),
  ];
}

function differences(stage: Stage, { before, after, fieldIds }: RecordChange): RecordEvent['changes'] {
  const changes: RecordEvent['changes'] = {};
  for (const id of fieldIds) {
    const field = stage.schema.fields.get(id);
    if (field) changes[id] = changeOf(field, before && cellOf(before, field), cellOf(after, field));
  }
  return changes;
}
const MAX_COMPUTED = 10_000;
function changeOf(field: Field, from: StoredCell, to: StoredCell): CellChange {
  if (field.type === 'link') {
    const [before, after] = [new Set((from ?? []) as Id<'record'>[]), new Set((to ?? []) as Id<'record'>[])];
    return { added: [...after].filter((id) => !before.has(id)), removed: [...before].filter((id) => !after.has(id)) };
  }
  return COMPUTED_TYPES.has(field.type) && JSON.stringify([from, to]).length > MAX_COMPUTED ? { tooLong: true } : { from, to };
}
/** Also created, modified and number, which are not among the stored cells. */
function allCells(stage: Stage, record: StoredRecord): RecordEvent['after'] {
  const cells: NonNullable<RecordEvent['after']> = {};
  for (const field of stage.schema.tables.get(record.tableId)?.fields ?? []) {
    const cell = cellOf(record, field);
    if (cell !== null) cells[field.id] = cell;
  }
  return cells;
}
/** Of links, also those that were taken away, and of lookups that show links. */
function linkNames(stage: Stage, record: StoredRecord, changes: RecordEvent['changes']): RecordEvent['linkNames'] {
  const names: NonNullable<RecordEvent['linkNames']> = {};
  for (const change of Object.values(changes)) {
    if (!('removed' in change)) continue;
    // One that goes to the trash with this save has no name here. It is read from there.
    for (const id of change.removed) { const name = stage.context.linkName(id); if (name !== '') names[id] = name; }
  }
  for (const field of stage.schema.tables.get(record.tableId)?.fields ?? []) {
    if (behaviourOf(field, stage.context) !== 'link') continue;
    for (const id of itemsOf(field, cellOf(record, field)) as Id<'record'>[]) names[id] ??= stage.context.linkName(id);
  }
  return names;
}

const lookupsOf = (stage: Stage, target: Field) => [...stage.schema.fields.values()].filter((field) => field.type === 'lookup').filter((field) => field.options.targetFieldId === target.id);
/** Records that show the name of a renamed one, as a link or through lookups, and didn't change themselves. */
function recordsShowingNewNames(stage: Stage, changes: readonly RecordChange[]): StoredRecord[] {
  const changed = new Set(changes.map((change) => change.id));
  const found = new Map<Id<'record'>, StoredRecord>();
  const showing: [Field, Set<Id<'record'>>][] = [];
  for (const { kind, tableId, id, before, after, fieldIds } of changes) {
    const primary = primaryOf(stage, tableId);
    if (kind !== 'updated' || !before || !primary || !fieldIds.has(primary.id)) continue;
    if (cellText(primary, cellOf(before, primary), stage.context) === cellText(primary, cellOf(after, primary), stage.context)) continue;
    for (const field of linkFieldsTo(stage.schema, tableId)) {
      for (const linking of stage.linking(field, [id])) {
        const record = changed.has(linking) ? undefined : stage.record(field.tableId, linking);
        if (record) found.set(linking, record);
      }
      // A lookup can show the link, and another lookup that one.
      showing.push([field, new Set(stage.linking(field, [id]))]);
      for (let next = showing.pop(); next; next = showing.pop()) {
        const [shown, holders] = next;
        for (const lookup of lookupsOf(stage, shown)) {
          const link = stage.schema.fields.get(lookup.options.linkFieldId);
          if (link?.type !== 'link') continue;
          const further = stage.linking(link, holders);
          for (const other of further) { const record = changed.has(other) ? undefined : stage.record(lookup.tableId, other); if (record) found.set(other, record); }
          if (further.size > 0) showing.push([lookup, further]);
        }
      }
    }
  }
  return [...found.values()];
}

/** Triggers that wait for exactly this kind of event. All others wait for changes of records, and one that changes nothing can't start them. */
const SIGNALS: ReadonlySet<string> = new Set<EventKind & TriggerType>(['buttonClicked', 'commentCreated', 'reactionAdded']);
/** Whether an automation that is on can start with such an event in this table. If not, the event needs no copy of the record. */
function awaited(stage: Stage): (tableId: Id<'table'>, kind: EventKind) => boolean {
  const rows = prepared(stage.db, `SELECT DISTINCT json_extract(v.definition, '$.trigger.tableId') AS id, json_extract(v.definition, '$.trigger.type') AS type FROM automations a
    JOIN automation_versions v ON v.automation_id = a.id AND v.version = a.live_version
    WHERE a.base_id = ? AND a.state = 'on' AND a.deleted_at IS NULL`).all(stage.schema.id);
  return (tableId, kind) => rows.some(({ id, type }) => id === tableId && (SIGNALS.has(kind) ? type === kind : !SIGNALS.has(String(type))));
}

export function saveEvents(stage: Pick<Stage, 'db'>, events: readonly NewEvent[]): RecordEvent[] {
  const json = (value: unknown): string | null => (value === null ? null : JSON.stringify(value));
  const insert = prepared(stage.db, `INSERT INTO events (at, kind, base_id, table_id, record_id, revision, changes, after, link_names, subject, cause)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  return events.map((event) => {
    // Time alone writes no history. Without an automation that waits for it, nobody would ever read the entry (decision 004).
    if (event.cause.via === 'clock' && event.after === null) return { seq: 0, ...event };
    const { lastInsertRowid } = insert.run(event.at, event.kind, event.baseId, event.tableId, event.recordId, event.revision,
      JSON.stringify(event.changes), json(event.after), json(event.linkNames), json(event.subject), JSON.stringify(event.cause));
    return { seq: Number(lastInsertRowid), ...event };
  });
}
