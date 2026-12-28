import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { openDatabase } from '../../src/db/open.ts';
import { createIn } from '../../src/data/records/create.ts';
import { deleteIn } from '../../src/data/records/remove.ts';
import { updateIn } from '../../src/data/records/update.ts';
import { createRecords, deleteRecords, restoreRecords, updateRecords } from '../../src/data/records/write.ts';
import { addAutomation, baseId, everything, fromDatabase, p, recalculate, refusal, rowsIn, snapshot, t, tables, world } from './fixture.ts';
import type { World } from './fixture.ts';

const { projects, tasks, contracts } = tables;
const system = { userId: null, via: 'system' } as const;

describe('all or nothing', () => {
  /** Runs `work` in worlds that fail at different places and checks that nothing is left of it. */
  const failing = (w: World, work: () => unknown, message: RegExp) => {
    const before = [rowsIn(w.db), everything(w.store.memory)];
    const { length } = w.commits;
    expect(work).toThrow(message);
    expect([rowsIn(w.db), everything(w.store.memory)]).toEqual(before);
    expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
    expect(w.commits).toHaveLength(length);
    expect(w.db.isTransaction).toBe(false);
  };
  const filled = (w: World) => {
    const [house = 'recX', garden = 'recX'] = w.create(projects, { [p.name]: 'House' }, { [p.name]: 'Garden' });
    const [a = 'recX', b = 'recX'] = w.create(tasks, { [t.title]: 'A', [t.project]: [house] }, { [t.title]: 'B', [t.project]: [house], [t.mentions]: [house] });
    return { house, garden, a, b };
  };
  it('when the recalculation, an event, the last step or the COMMIT fails', () => {
    let broken = false;
    const w = world({ recalculate: (stage) => { recalculate(stage); if (broken) throw new Error('broken formula'); } });
    const { house, garden, a, b } = filled(w);
    const works = [
      () => w.create(projects, { [p.name]: 'X', [p.tasks]: [a, b] }), () => w.update(projects, garden, { [p.tasks]: [b], [p.name]: 'Y' }),
      () => deleteRecords(w.store, w.all, { tableId: projects, ids: [house] }),
    ];
    broken = true;
    for (const work of works) failing(w, work, /broken formula/);
    broken = false;
    w.db.exec("CREATE TRIGGER stop BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT, 'disk full'); END");
    for (const work of works) failing(w, work, /disk full/);
    w.db.exec('DROP TRIGGER stop');
    failing(w, () => w.store.transaction(baseId, system, (stage) => { stage.setCell(projects, house, p.name, 'Z', true); }, () => { throw new Error('step not saved'); }), /step not saved/);
    failing(w, () => w.store.transaction(baseId, system, (stage) => {
      stage.setCell(projects, house, p.name, 'Z', true);
      // Deferred, so that only the COMMIT notices.
      w.db.exec('PRAGMA defer_foreign_keys = ON');
      w.db.prepare('INSERT INTO links VALUES (?, ?, ?, 1, 1)').run(t.project, 'recNowhere', house);
    }, () => null), /FOREIGN KEY/);
    failing(w, () => w.store.transaction(baseId, system, async () => null, () => Promise.resolve()), /cannot wait/);
    for (const work of works) expect(work).not.toThrow();
  });
  it('when a later record of the request is refused, also while restoring', () => {
    const w = world();
    const { house, garden, a } = filled(w);
    failing(w, () => createRecords(w.store, w.all, { tableId: projects, records: [{ fields: { [p.tasks]: [a] } }, { fields: { [p.budget]: 'x' } }] }), /number/);
    failing(w, () => updateRecords(w.store, w.all, { tableId: projects, records: [{ id: garden, fields: { [p.tasks]: [a] } }, { id: house, fields: { [p.owner]: newId('user') } }] }), /person/);
    deleteRecords(w.store, w.all, { tableId: tasks, ids: [a] });
    failing(w, () => restoreRecords(w.store, w.all, { tableId: tasks, ids: [a, newId('record')] }), /record/);
  });
  it('and a table that was first read in a failed transaction is read again', () => {
    const w = world();
    const { a } = filled(w);
    w.store.memory.schemaChanged(baseId, { tables: Object.values(tables), blank: new Set() });
    expect(w.store.memory.loadedTables()).toEqual([]);
    expect(() => w.store.transaction(baseId, system, (stage) => {
      stage.create({ id: 'recNew', tableId: projects, number: 9, revision: 1, cells: { [p.name]: 'New' }, createdAt: stage.now, createdBy: null, modifiedAt: stage.now, modifiedBy: null });
    }, (_, stage) => { expect([...stage.records(projects)]).toHaveLength(3); throw new Error('late'); })).toThrow('late');
    expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
    expect(w.cell(tasks, a, t.title)).toBe('A');
  });
});

describe('memory', () => {
  it('drops the longest unused table above the limit, but none that is held', () => {
    const w = world({ maxRecordsInMemory: 3 });
    w.create(projects, {}, {});
    w.create(tasks, {}, {});
    w.create(contracts, {});
    snapshot(w.store.memory, projects);
    const hold = w.store.memory.hold(baseId);
    hold?.table(projects);
    snapshot(w.store.memory, tasks);
    expect(w.store.memory.loadedTables()).toEqual([projects]);
    hold?.table(tasks);
    hold?.table(contracts);
    snapshot(w.store.memory, contracts);
    expect(w.store.memory.loadedTables()).toHaveLength(3);
    hold?.release();
    expect(w.store.memory.loadedTables()).toEqual([tasks, contracts]);
    expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
  });
  it('takes over records of a table that the transaction did not read itself', () => {
    const w = world();
    snapshot(w.store.memory, projects);
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House' });
    expect(w.cell(projects, house, p.name)).toBe('House');
  });
  it('follows changes of the schema and hides both fields of a link when one is in the trash', () => {
    const w = world();
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House', [p.budget]: 4 });
    const [task = 'recX'] = w.create(tasks, { [t.project]: [house] });
    const inTrash = (id: string, at: string | null) => { w.db.prepare('UPDATE fields SET deleted_at = ? WHERE id = ?').run(at, id); w.store.memory.schemaChanged(baseId); };
    inTrash(t.project, 'now');
    inTrash(p.budget, 'now');
    expect(w.get(projects, house)?.cells).toEqual({ [p.name]: 'House', [p.count]: 1, [p.watchTime]: expect.any(String), [p.watchBy]: expect.any(String) });
    expect(() => w.update(projects, house, { [p.tasks]: [] })).toThrow(refusal('notFound') as Error);
    w.update(projects, house, { [p.name]: 'Villa' });
    inTrash(t.project, null);
    inTrash(p.budget, null);
    expect(w.get(projects, house)?.cells).toMatchObject({ [p.name]: 'Villa', [p.budget]: 4, [p.tasks]: [task] });
    w.db.prepare("UPDATE tables SET deleted_at = 'now' WHERE id = ?").run(tasks);
    w.store.memory.schemaChanged(baseId);
    expect(w.store.memory.schema(baseId)?.fields.has(p.tasks)).toBe(false);
    expect(() => w.create(tasks, {})).toThrow(refusal('notFound') as Error);
  });
  it('keeps tables whose records stay right when only a name changed', () => {
    const w = world();
    w.create(projects, {});
    snapshot(w.store.memory, projects);
    w.db.prepare("UPDATE fields SET name = 'Title' WHERE id = ?").run(p.name);
    w.store.memory.schemaChanged(baseId);
    expect(w.store.memory.schema(baseId)?.fields.get(p.name)?.name).toBe('Title');
    expect(w.store.memory.loadedTables()).toContain(projects);
  });
});

describe('listeners', () => {
  it('hear of a commit after it, in order, and cannot harm it', () => {
    const w = world();
    const heard: string[] = [];
    w.store.onCommit(() => { throw new Error('socket gone'); });
    w.store.onCommit(({ events }) => {
      expect(w.db.isTransaction).toBe(false);
      heard.push(`first ${events.map((event) => event.kind).join()}`);
      if (heard.length === 1) w.create(tasks, {});
    });
    const stop = w.store.onCommit(({ events }) => { heard.push(`second ${String(events[0]?.tableId === projects)}`); });
    w.create(projects, {});
    expect(heard).toEqual(['first recordCreated', 'second true', 'first recordCreated', 'second false']);
    expect(w.errors).toHaveLength(2);
    stop();
    w.create(projects, {});
    expect(heard).toHaveLength(5);
    expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
  });
});

it('several steps in one transaction make one event per record', () => {
  const w = world();
  addAutomation(w.db, projects);
  const [house = 'recX'] = w.create(projects, { [p.name]: 'House' });
  w.store.transaction(baseId, system, (stage) => {
    stage.setCell(projects, house, p.name, 'A', true);
    stage.setCell(projects, house, p.name, 'B', true);
    stage.setCell(projects, house, p.budget, 5, true);
    stage.setCell(projects, house, p.budget, null, true);
  }, () => null);
  expect(w.commits.at(-1)?.events.map((event) => [event.revision, event.changes[p.name], p.budget in event.changes])).toEqual([[2, { from: 'House', to: 'B' }, false]]);
});

it('several requests fit into one transaction, also when the last one deletes what the first one made', () => {
  const w = world();
  const [house = 'recX'] = w.create(projects, { [p.name]: 'House' });
  const made = w.store.transaction(baseId, w.all.cause, (stage) => {
    const [task = 'recX', other = 'recX'] = createIn(stage, w.all, { tableId: tasks, records: [{ fields: { [t.project]: [house] } }, { fields: {} }] });
    updateIn(stage, w.all, { tableId: tasks, records: [{ id: other, fields: { [t.title]: 'Other', [t.blocks]: [task] } }] });
    deleteIn(stage, w.all, { tableId: tasks, ids: [task] });
    expect(() => stage.setComputed(tasks, task, t.label, 'x')).toThrow(/in the trash/);
    return { task, other };
  }, (value) => value);
  expect(w.commits.at(-1)?.events.map((event) => [event.kind, event.recordId])).toEqual([['recordDeleted', made.task], ['recordCreated', made.other]]);
  expect([w.cell(projects, house, p.tasks), w.cell(tasks, made.other, t.label)]).toEqual([null, 'Other @ ']);
  expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
  expect(restoreRecords(w.store, w.all, { tableId: tasks, ids: [made.task] }).records[0]?.revision).toBe(2);
  expect([w.cell(projects, house, p.tasks), w.cell(tasks, made.other, t.blocks)]).toEqual([[made.task], [made.task]]);
  expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
});

it('a real file has the same content after it is opened again', () => {
  const folder = mkdtempSync(join(tmpdir(), 'sharetable-'));
  const file = join(folder, 'test.db');
  try {
    const w = world({ file });
    const [house = 'recX'] = w.create(projects, { [p.name]: 'House' }, { [p.name]: 'Garden' });
    const [a = 'recX'] = w.create(tasks, { [t.project]: [house] }, { [t.project]: [house] });
    deleteRecords(w.store, w.all, { tableId: tasks, ids: [a] });
    const state = everything(w.store.memory);
    w.db.close();
    const again = openDatabase(file);
    expect(fromDatabase(again)).toEqual(state);
    again.close();
  } finally { rmSync(folder, { recursive: true, force: true }); }
});
