import { expect } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Actor, Cause, CellChange, Door, FieldAccess, FieldType, FilterGroup, Id, Permission, StoredCell, StoredRecord, TableAccess } from '@sharetable/shared';
import { openDatabase } from '../../src/db/open.ts';
import type { Database } from '../../src/db/open.ts';
import type { Gate, LinkSight } from '../../src/data/gate.ts';
import type { Recalculate } from '../../src/data/memory/stage.ts';
import type { GateOf } from '../../src/data/notifications/tell.ts';
import { Memory } from '../../src/data/memory/memory.ts';
import { RecordStore } from '../../src/data/records/store.ts';
import type { Commit } from '../../src/data/records/store.ts';
import { createRecords, updateRecords } from '../../src/data/records/write.ts';

/** Invented base: projects with tasks and one contract each. Tasks can block each other and can mention projects without a field on that side. */
export const users = { ada: newId('user'), ben: newId('user'), gone: newId('user') };
export const baseId = newId('base');
export const tables = { projects: newId('table'), tasks: newId('table'), contracts: newId('table') };
export const options = { open: newId('option'), done: newId('option') };
const ids = <const N extends string>(...names: N[]) => Object.fromEntries(names.map((name) => [name, newId('field')])) as Record<N, Id<'field'>>;
export const p = ids('name', 'status', 'tags', 'budget', 'owner', 'team', 'files', 'tasks', 'contract', 'count', 'watchTime', 'watchBy', 'modified', 'modifiedBy', 'nr', 'created');
export const t = ids('title', 'notes', 'project', 'blocks', 'blockedBy', 'mentions', 'label', 'watchLinks');
export const c = ids('title', 'project');

const choices = { options: [{ id: options.open, name: 'Open', color: 'blue' }, { id: options.done, name: 'Done', color: 'green' }] };
const link = (tableId: Id<'table'>, reverseFieldId: Id<'field'> | null, side: 'from' | 'to', single = false) => ['link', { tableId, reverseFieldId, side, single }] as const;
const FIELDS: [Id<'table'>, Record<string, Id<'field'>>, Record<string, readonly [FieldType, unknown]>][] = [
  [tables.projects, p, {
    name: ['text', {}], status: ['singleSelect', choices], tags: ['multiSelect', choices], budget: ['number', { precision: 2, allowNegative: true }],
    owner: ['singleUser', {}], team: ['multiUser', {}], files: ['attachment', {}], tasks: link(tables.tasks, t.project, 'to'), contract: link(tables.contracts, c.project, 'from', true),
    count: ['count', { linkFieldId: p.tasks, filter: null }], watchTime: ['modifiedTime', { withTime: true, watchedFieldIds: [p.name, p.count] }], watchBy: ['modifiedBy', { watchedFieldIds: [p.name, p.count] }],
    modified: ['modifiedTime', { withTime: true, watchedFieldIds: null }], modifiedBy: ['modifiedBy', { watchedFieldIds: null }], nr: ['autonumber', {}], created: ['createdTime', { withTime: true }],
  }],
  [tables.tasks, t, {
    title: ['text', {}], notes: ['longText', { rich: false }], project: link(tables.projects, p.tasks, 'from', true), blocks: link(tables.tasks, t.blockedBy, 'from'), blockedBy: link(tables.tasks, t.blocks, 'to'),
    mentions: link(tables.projects, null, 'from'), label: ['formula', { formula: 'title & project', result: 'text', timeZone: 'UTC' }], watchLinks: ['modifiedTime', { withTime: true, watchedFieldIds: [t.project] }],
  }],
  [tables.contracts, c, { title: ['text', {}], project: link(tables.projects, p.contract, 'to', true) }],
];

/** Counts the tasks of a project and gives each task the label "title @ project". */
export const recalculate: Recalculate = (stage) => {
  const labels = new Set<Id<'record'>>();
  for (const { tableId, id, kind, fieldIds } of stage.changes()) {
    if (kind === 'deleted') continue;
    const has = (...any: Id<'field'>[]) => kind !== 'updated' || any.some((field) => fieldIds.has(field));
    if (tableId === tables.tasks && has(t.title, t.project)) labels.add(id);
    if (tableId !== tables.projects) continue;
    if (has(p.tasks)) stage.setComputed(tableId, id, p.count, ((stage.record(tableId, id)?.cells[p.tasks] ?? []) as string[]).length);
    const field = stage.schema.fields.get(t.project);
    if (has(p.name) && field?.type === 'link') for (const task of stage.linking(field, [id])) labels.add(task);
  }
  for (const id of labels) {
    const task = stage.record(tables.tasks, id);
    const [project] = (task?.cells[t.project] ?? []) as Id<'record'>[];
    const name = project ? stage.record(tables.projects, project)?.cells[p.name] ?? '?' : '';
    stage.setComputed(tables.tasks, id, t.label, `${String(task?.cells[t.title] ?? '')} @ ${String(name)}`);
  }
};

export function fillDatabase(db: Database): void {
  const at = '2026-12-01T00:00:00.000Z';
  const user = db.prepare('INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  user.run(users.ada, 'ada@example.com', 'Ada', 'x', 'active', at);
  user.run(users.ben, 'ben@example.com', 'Ben', 'x', 'active', at);
  user.run(users.gone, 'gone@example.com', 'Gone', 'x', 'removed', at);
  const workspace = newId('workspace');
  db.prepare('INSERT INTO workspaces (id, name, position, created_at) VALUES (?, ?, 1, ?)').run(workspace, 'Studio', at);
  db.prepare('INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, ?, ?, ?, 1, ?)').run(baseId, workspace, 'Work', 'UTC', at);
  FIELDS.forEach(([tableId, names, types], index) => {
    db.prepare('INSERT INTO tables (id, base_id, name, primary_field_id, position, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(tableId, baseId, `Table ${index}`, names['name'] ?? names['title'] ?? null, index, at);
    Object.entries(types).forEach(([name, [type, settings]], position) => {
      db.prepare('INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(names[name] ?? '', tableId, name, type, JSON.stringify(settings), position, at);
    });
  });
}

export interface World {
  db: Database; store: RecordStore; commits: Commit[]; errors: unknown[]; clock: { ms: number };
  /** Full rights. */ all: Gate;
  create(tableId: Id<'table'>, ...cells: Record<string, unknown>[]): Id<'record'>[];
  update(tableId: Id<'table'>, id: Id<'record'>, fields: Record<string, unknown>): void;
  get(tableId: Id<'table'>, id: Id<'record'>): StoredRecord | undefined;
  cell(tableId: Id<'table'>, id: Id<'record'>, fieldId: Id<'field'>): StoredCell;
}
export function world(more: { file?: string; maxRecordsInMemory?: number; recalculate?: Recalculate; /** Without it nobody is told anything. */ gateOf?: GateOf } = {}): World {
  const db = openDatabase(more.file ?? ':memory:');
  fillDatabase(db);
  const clock = { ms: Date.parse('2026-12-25T10:00:00.000Z') };
  const errors: unknown[] = [];
  const store = new RecordStore({ db, clock: () => clock.ms, recalculate: more.recalculate ?? recalculate, maxRecordsInMemory: more.maxRecordsInMemory ?? 1_000_000, onListenerError: (error) => errors.push(error), ...(more.gateOf ? { gatesNow: () => more.gateOf! } : {}) });
  const commits: Commit[] = [];
  store.onCommit((commit) => commits.push(commit));
  const all = gate();
  const get = (tableId: Id<'table'>, id: Id<'record'>) => snapshot(store.memory, tableId)[id];
  return {
    db, store, commits, errors, clock, all, get,
    create: (tableId, ...cells) => createRecords(store, all, { tableId, records: cells.map((fields) => ({ fields })) }).records.map((record) => record.id),
    update: (tableId, id, fields) => { updateRecords(store, all, { tableId, records: [{ id, fields }] }); },
    cell: (tableId, id, fieldId) => get(tableId, id)?.cells[fieldId] ?? null,
  };
}

export interface Rights {
  userId?: Id<'user'> | null; readOnly?: boolean; actor?: Actor; cause?: Cause; door?: Door; /** The order of a page. */ doorSort?: TableAccess['doorSort'];
  /** People this one may not know. */ strangers?: Id<'user'>[];
  /** Without an entry: everything. */ permissions?: Partial<Record<Id<'table'>, Permission[]>>;
  /** Without an entry: editable. */ fields?: Record<Id<'field'>, FieldAccess>;
  rows?: Partial<Record<Id<'table'>, FilterGroup[] | null>>; doors?: Partial<Record<Id<'table'>, FilterGroup>>;
  /** Without an entry: the rows of the table, with names. */ links?: Partial<Record<Id<'table'>, LinkSight | null>>;
}
export function gate(rights: Rights = {}): Gate {
  const userId = rights.userId === undefined ? users.ada : rights.userId;
  const rowsOf = (tableId: Id<'table'>) => rights.rows?.[tableId] ?? null;
  return {
    actor: rights.actor ?? { kind: 'user', userId: userId ?? users.ada, sessionId: newId('session') }, userId, usersInMyGroups: new Set(userId ? [userId] : []),
    door: rights.door ?? { via: 'base' }, readOnly: rights.readOnly ?? false, cause: rights.cause ?? { userId, via: 'app' },
    table: (tableId) => ({
      tableId, permissions: new Set(rights.permissions?.[tableId] ?? ['record.read', 'record.create', 'record.update', 'record.delete', 'schema.manage']),
      fields: new Map(FIELDS.filter(([id]) => id === tableId).flatMap(([, names]) => Object.values(names)).map((id) => [id, rights.fields?.[id] ?? 'editable'])),
      recordFilters: rowsOf(tableId), doorFilter: rights.doors?.[tableId] ?? null, ...(rights.doorSort ? { doorSort: rights.doorSort } : {}),
    }),
    through: () => { throw new Error('There are no pages here'); },
    mayName: (id) => id === userId || !rights.strangers?.includes(id), knowsPeople: () => true,
    asLinks: (tableId) => { const own = rights.links?.[tableId]; return own === undefined ? { recordFilters: rowsOf(tableId), nameReadable: true } : own; },
  };
}
export const where = (fieldId: Id<'field'>, operator: 'is' | 'isNot' | 'contains' | 'isEmpty' | 'doesNotContain', value?: string): FilterGroup =>
  ({ match: 'all', items: [value === undefined ? { fieldId, operator } : { fieldId, operator, value }] });

export function snapshot(memory: Memory, tableId: Id<'table'>): Record<Id<'record'>, StoredRecord> {
  const hold = memory.hold(baseId);
  try { return structuredClone(Object.fromEntries(hold?.table(tableId) ?? [])); } finally { hold?.release(); }
}
export const everything = (memory: Memory) => Object.values(tables).map((id) => snapshot(memory, id));
/** What a program started now would read. */
export const fromDatabase = (db: Database) => everything(new Memory(db, Infinity));
/** Every row that writing records can change. */
export const rowsIn = (db: Database) => ['records', 'links', 'events', 'fields', 'tables'].map((table) => db.prepare(`SELECT * FROM ${table}`).all());

export interface EventRow { kind: string; id: string; revision: number; changes: Record<string, CellChange>; after: Record<string, StoredCell> | null; names: Record<string, string> | null; subject: unknown; cause: Cause }
export const eventsAfter = (db: Database, seq = 0): EventRow[] => db.prepare('SELECT * FROM events WHERE seq > ? ORDER BY seq').all(seq).map((row) => ({
  kind: String(row['kind']), id: String(row['record_id']), revision: Number(row['revision']), changes: JSON.parse(String(row['changes'])),
  after: JSON.parse(String(row['after'])), names: JSON.parse(String(row['link_names'])), subject: JSON.parse(String(row['subject'])), cause: JSON.parse(String(row['cause'])),
}));
export const lastSeq = (db: Database): number => Number(db.prepare('SELECT max(seq) AS seq FROM events').get()?.['seq'] ?? 0);
export function addAutomation(db: Database, tableId: Id<'table'>, state: 'on' | 'off' | 'pausedLoop' = 'on', type = 'recordCreated'): Id<'automation'> {
  const id = newId('automation');
  db.prepare("INSERT INTO automations (id, base_id, name, draft, live_version, state, position, created_at) VALUES (?, ?, 'A', '{}', 1, ?, 1, 't')").run(id, baseId, state);
  db.prepare("INSERT INTO automation_versions VALUES (?, 1, ?, 'published', NULL, 't')").run(id, JSON.stringify({ trigger: { type, tableId }, steps: [] }));
  return id;
}
/** For toThrow. */
export const refusal = (code: string, ...path: (string | number)[]): unknown => expect.objectContaining({ name: 'AppError', code, ...(path.length > 0 ? { path } : {}) });
