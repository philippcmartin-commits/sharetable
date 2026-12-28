import { COMPUTED_TYPES, newId } from '@sharetable/shared';
import type { Cause, FieldType, Id, RecordEvent, StoredCell } from '@sharetable/shared';
import { recalculate, recalculateFields } from '../../src/data/calculation/recalculate.ts';
import type { Gate } from '../../src/data/gate.ts';
import { Memory } from '../../src/data/memory/memory.ts';
import { Stage } from '../../src/data/memory/stage.ts';
import { RecordStore } from '../../src/data/records/store.ts';
import { createRecords, deleteRecords, restoreRecords, updateRecords } from '../../src/data/records/write.ts';
import { openDatabase } from '../../src/db/open.ts';

export type FieldId = Id<'field'>;
export type TableId = Id<'table'>;
export type RecordId = Id<'record'>;
export type Spec = readonly [FieldType, unknown?];
export const user = newId('user');

/** A base with whatever tables and fields a test names. IDs are chosen before, so that formulas can use them. */
export class Base {
  readonly db = openDatabase(':memory:');
  readonly id = newId('base');
  readonly events: RecordEvent[] = [];
  readonly clock = { ms: Date.parse('2026-12-25T10:00:00.000Z') };
  readonly store = new RecordStore({ db: this.db, clock: () => this.clock.ms, recalculate, maxRecordsInMemory: 1_000_000, onListenerError: (error) => { throw error; } });
  #position = 0;

  constructor(tables: Record<TableId, Record<FieldId, Spec>>) {
    const workspace = newId('workspace');
    this.db.prepare("INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?, 'ada@example.com', 'Ada', 'x', 'active', 't')").run(user);
    this.db.prepare("INSERT INTO workspaces (id, name, position, created_at) VALUES (?, 'W', 1, 't')").run(workspace);
    this.db.prepare("INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, ?, 'B', 'Europe/Berlin', 1, 't')").run(this.id, workspace);
    for (const [tableId, fields] of Object.entries(tables)) {
      this.db.prepare("INSERT INTO tables (id, base_id, name, primary_field_id, position, created_at) VALUES (?, ?, ?, ?, 1, 't')").run(tableId, this.id, tableId, Object.keys(fields)[0] ?? null);
      for (const [id, spec] of Object.entries(fields)) this.insertField(tableId as TableId, id as FieldId, spec);
    }
    // Settles the types of results, as saving a field does.
    this.store.structure(this.id, () => ({ value: null }));
    this.store.onCommit((commit) => this.events.push(...commit.events));
  }
  insertField(tableId: TableId, id: FieldId, [type, options = {}]: Spec): void {
    this.db.prepare("INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, ?, 't')").run(id, tableId, id, type, JSON.stringify(options), this.#position += 1);
  }
  get gate(): Gate {
    const fieldsOf = (id: TableId) => new Map([...this.store.memory.schema(this.id)?.tables.get(id)?.fields ?? []].map((field) => [field.id, 'editable'] as const));
    const cause: Cause = { userId: user, via: 'app' };
    return {
      actor: { kind: 'user', userId: user, sessionId: newId('session') }, door: { via: 'base' }, userId: user, usersInMyGroups: new Set([user]), readOnly: false, cause,
      table: (tableId) => ({ tableId, permissions: new Set(['record.read', 'record.create', 'record.update', 'record.delete', 'schema.manage'] as const), fields: fieldsOf(tableId), recordFilters: null, doorFilter: null }),
      mayName: () => true, knowsPeople: () => true, through: () => { throw new Error('There are no pages here'); }, asLinks: () => ({ recordFilters: null, nameReadable: true }),
    };
  }
  add(tableId: TableId, fields: Record<FieldId, unknown>): RecordId { return createRecords(this.store, this.gate, { tableId, records: [{ fields }] }).records[0]!.id; }
  set(tableId: TableId, id: RecordId, fields: Record<FieldId, unknown>): void { updateRecords(this.store, this.gate, { tableId, records: [{ id, fields }] }); }
  remove(tableId: TableId, ...ids: RecordId[]): void { deleteRecords(this.store, this.gate, { tableId, ids }); }
  restore(tableId: TableId, ...ids: RecordId[]): void { restoreRecords(this.store, this.gate, { tableId, ids }); }
  records(tableId: TableId) {
    const hold = this.store.memory.hold(this.id);
    try { return [...hold?.table(tableId)?.values() ?? []]; } finally { hold?.release(); }
  }
  cell(tableId: TableId, id: RecordId, fieldId: FieldId): StoredCell { return this.records(tableId).find((record) => record.id === id)?.cells[fieldId] ?? null; }
  revision(tableId: TableId, id: RecordId): number | undefined { return this.records(tableId).find((record) => record.id === id)?.revision; }

  /** Everything computed from scratch, from what the database has. Returns the cells that differ from what is stored; must be none. */
  wrongCells(): string[] {
    const hold = new Memory(this.db, Infinity).hold(this.id)!;
    const stage = new Stage(this.db, hold, this.clock.ms);
    recalculateFields(stage, [...stage.schema.fields.values()].filter((field) => COMPUTED_TYPES.has(field.type)).map((field) => field.id));
    return stage.changes().flatMap(({ id, before, after, fieldIds }) => [...fieldIds].map((field) => `${id} ${field}: ${JSON.stringify(before?.cells[field])} should be ${JSON.stringify(after.cells[field])}`));
  }
}

export const link = (tableId: TableId, reverseFieldId: FieldId | null, side: 'from' | 'to' = 'from', single = false): Spec => ['link', { tableId, reverseFieldId, side, single }];
export const formula = (text: string, timeZone = 'Europe/Berlin'): Spec => ['formula', { formula: text, result: 'text', timeZone }];
export const lookup = (linkFieldId: FieldId, targetFieldId: FieldId, filter: unknown = null): Spec => ['lookup', { linkFieldId, targetFieldId, filter }];
export const rollup = (linkFieldId: FieldId, targetFieldId: FieldId, text: string, filter: unknown = null): Spec => ['rollup', { linkFieldId, targetFieldId, filter, formula: text, result: 'text', timeZone: 'Europe/Berlin' }];
export const count = (linkFieldId: FieldId, filter: unknown = null): Spec => ['count', { linkFieldId, filter }];
export const number: Spec = ['number', { precision: 2, allowNegative: true }];
export const ids = <const N extends string>(...names: N[]) => Object.fromEntries(names.map((name) => [name, newId('field')])) as Record<N, FieldId>;
