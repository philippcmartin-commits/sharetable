import { expect } from 'vitest';
import { newId } from '@sharetable/shared';
import type { ApiRecord, FieldAccess, Id, LookupItem, StoredCell, TableAccess, ViewConfig } from '@sharetable/shared';
import type { Gate } from '../../src/data/gate.ts';
import type { Recalculate } from '../../src/data/memory/stage.ts';
import { ReadBudget } from '../../src/data/query/budget.ts';
import type { LimitReached, ReadLimits } from '../../src/data/query/budget.ts';
import { Cursors } from '../../src/data/query/cursors.ts';
import type { CursorLimits } from '../../src/data/query/cursors.ts';
import { queryRecords } from '../../src/data/query/read.ts';
import type { Reads } from '../../src/data/query/read.ts';
import type { QueryInput } from '../../src/data/query/plan.ts';
import { gate, p, recalculate, t, tables, where, world as recordWorld } from '../records/fixture.ts';
import type { Rights, World as RecordWorld } from '../records/fixture.ts';

/** Lookups on top of the invented base. `taskMentions` shows links, `projectTitles` is a lookup of a lookup. */
export const look = { taskTitles: newId('field'), taskMentions: newId('field'), projectTitles: newId('field'), projectName: newId('field') };
const { projects, tasks, contracts } = tables;
const contractProject = { id: '' as Id<'field'> };
const LOOKUPS = (): [Id<'field'>, Id<'table'>, string, Id<'field'>, Id<'table'>, Id<'field'>][] => [
  [look.taskTitles, projects, 'taskTitles', p.tasks, tasks, t.title],
  [look.taskMentions, projects, 'taskMentions', p.tasks, tasks, t.mentions],
  [look.projectTitles, contracts, 'projectTitles', contractProject.id, projects, look.taskTitles],
  [look.projectName, contracts, 'projectName', contractProject.id, projects, p.name],
];
const tableOf = (id: Id<'field'>): Id<'table'> | undefined => LOOKUPS().find(([field]) => field === id)?.[1];

/** Works out every lookup of every record again. Slow and simple. */
const withLookups: Recalculate = (stage) => {
  recalculate(stage);
  for (const [field, tableId, , link, target, shown] of LOOKUPS()) {
    for (const record of [...stage.records(tableId)]) {
      const items = ((record.cells[link] ?? []) as Id<'record'>[]).flatMap((id): LookupItem[] => {
        const cell = stage.record(target, id)?.cells[shown] ?? null;
        if (cell === null) return [];
        return [{ recordId: id, value: (shown === look.taskTitles ? (cell as LookupItem[]).flatMap((item) => item.value) : cell) as string }];
      });
      stage.setComputed(tableId, record.id, field, items as StoredCell);
    }
  }
};

export interface World extends RecordWorld {
  reads: Reads; reached: LimitReached[]; limits: ReadLimits;
  query(who: Gate, tableId: Id<'table'>, input?: Partial<QueryInput>): Promise<{ records: ApiRecord[]; cursor: string | null; readAt: number }>;
  /** Names of the primary field, in the order of the answer. */ names(who: Gate, tableId: Id<'table'>, input?: Partial<QueryInput>): Promise<unknown[]>;
  /** The refusal as [code, message, ...path], or "answered". */ refused(who: Gate, tableId: Id<'table'>, input: Partial<QueryInput>): Promise<unknown>;
  view(tableId: Id<'table'>, config: Partial<ViewConfig>, owner?: Id<'user'>): Id<'view'>;
}
export function world(more: { limits?: Partial<ReadLimits>; cursors?: Partial<CursorLimits> } = {}): World {
  const w = recordWorld({ recalculate: withLookups });
  contractProject.id = w.db.prepare("SELECT id FROM fields WHERE table_id = ? AND name = 'project'").get(contracts)?.['id'] as Id<'field'>;
  for (const [index, [id, tableId, name, linkFieldId, , targetFieldId]] of LOOKUPS().entries()) {
    w.db.prepare("INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, 'lookup', ?, ?, 't')").run(id, tableId, name, JSON.stringify({ linkFieldId, targetFieldId, filter: null }), 50 + index);
  }
  const reached: LimitReached[] = [];
  const limits: ReadLimits = { tokenRecordsPerHour: 5000, sessionRecordsPerHour: 100_000, pageWithoutExport: 100, ...more.limits };
  const clock = () => w.clock.ms;
  const reads: Reads = {
    store: w.store, cursors: new Cursors(clock, { people: { records: 1000, lists: 50, perOne: { records: 1000, lists: 20 } }, links: { records: 1000, lists: 50, perOne: { records: 1000, lists: 50 } }, idleMs: 60_000, ...more.cursors }),
    budget: new ReadBudget({ limits: () => limits, clock, onFirstRefusal: (one) => reached.push(one) }),
  };
  const query: World['query'] = (who, tableId, input = {}) => queryRecords(reads, who, tableId, { namesInAnswer: false, ...input });
  return {
    ...w, reads, reached, limits, query,
    async names(who, tableId, input) { return (await query(who, tableId, input)).records.map((record) => record.fields[tableId === projects ? p.name : tableId === tasks ? t.title : contractTitle()]); },
    async refused(who, tableId, input) {
      try { await query(who, tableId, input); return 'answered'; } catch (error) { const { code, message, path = [] } = error as { code: string; message: string; path?: unknown[] }; return [code, message, ...path]; }
    },
    view(tableId, config, owner) {
      const id = newId('view');
      const grid = (config.type ?? 'grid') === 'grid' ? { type: 'grid', group: [], rowHeight: 'short' } : {};
      const full = config.type === 'form' ? config : { ...grid, filter: null, sort: [], fields: [], color: null, mayReveal: false, ...config };
      w.db.prepare("INSERT INTO views (id, table_id, name, type, config, owner_id, position, created_at) VALUES (?, ?, 'V', ?, ?, ?, 1, 't')").run(id, tableId, full.type ?? '', JSON.stringify(full), owner ?? null);
      return id;
    },
  };
  function contractTitle(): string { return String(w.db.prepare("SELECT id FROM fields WHERE table_id = ? AND name = 'title'").get(contracts)?.['id']); }
}

/** Like `gate`, and knows the lookups. */
export function person(rights: Rights & { doorFields?: Id<'field'>[] } = {}): Gate {
  const base = gate(rights);
  return {
    ...base,
    table(tableId): TableAccess {
      const access = base.table(tableId);
      const lookups = Object.values(look).filter((id) => tableOf(id) === tableId).map((id): [Id<'field'>, FieldAccess] => [id, rights.fields?.[id] ?? 'editable']);
      return { ...access, fields: new Map([...access.fields, ...lookups]), ...(rights.doorFields ? { doorFields: new Set(rights.doorFields) } : {}) };
    },
  };
}
/** Sees no record whose name or title contains "secret". */
export const notSecret = { [projects]: [where(p.name, 'doesNotContain', 'secret')], [tasks]: [where(t.title, 'doesNotContain', 'secret')] };
/** For what `refused` returns. The place in the request follows. */
export const unknownField: unknown = expect.arrayContaining(['notFound', 'This field does not exist']);
