import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { inTransaction } from '../../src/db/open.ts';
import { createRecords, deleteRecords, updateRecords } from '../../src/data/records/write.ts';
import { baseId, everything, fromDatabase, p, t, tables, world } from './fixture.ts';
import type { World } from './fixture.ts';

const { projects, tasks } = tables;
const turn = () => new Promise((resolve) => { setImmediate(resolve); });

/** More records than one piece, all in the database and none in memory. */
function unread(): { w: World; roof: `rec${string}`; task: `rec${string}` } {
  const w = world();
  const insert = w.db.prepare("INSERT INTO records (id, table_id, number, cells, computed, created_at, modified_at) VALUES (?, ?, ?, json_object(?, 'P'), json_object(?, 0), '2026-12-01', '2026-12-01')");
  inTransaction(w.db, () => { for (let number = 1001; number <= 2500; number += 1) insert.run(newId('record'), projects, number, p.name, p.count); });
  const [roof = 'recX'] = w.create(projects, { [p.name]: 'Roof' });
  const [task = 'recX'] = w.create(tasks, { [t.title]: 'A', [t.project]: [roof] });
  w.store.memory.schemaChanged(baseId, { tables: Object.values(tables), blank: new Set() });
  return { w, roof, task };
}

describe('reading a table in pieces', () => {
  it('gives what reading it at once gives, with the tables it links to, also to several who wait', async () => {
    const { w } = unread();
    await Promise.all([w.store.memory.ready(tasks), w.store.memory.ready(projects), w.store.memory.ready(projects)]);
    expect(w.store.memory.loadedTables()).toEqual(expect.arrayContaining([projects, tasks]));
    expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
  });
  it('misses nothing that is saved during a break', async () => {
    const works: ((one: ReturnType<typeof unread>) => void)[] = [
      ({ w }) => { createRecords(w.store, w.all, { tableId: projects, records: [{ fields: { [p.name]: 'New' } }] }); },
      ({ w, roof }) => { updateRecords(w.store, w.all, { tableId: projects, records: [{ id: roof, fields: { [p.name]: 'Other' } }] }); },
      ({ w, task }) => { updateRecords(w.store, w.all, { tableId: tasks, records: [{ id: task, fields: { [t.project]: [] } }] }); },
      ({ w, roof }) => { deleteRecords(w.store, w.all, { tableId: projects, ids: [roof] }); },
      ({ w }) => { w.store.structure(baseId, (db) => { db.prepare("UPDATE fields SET deleted_at = 'now' WHERE id = ?").run(p.budget); return { value: null }; }); },
    ];
    for (const work of works) {
      for (let breaks = 0; breaks < 6; breaks += 1) {
        const one = unread();
        const reading = one.w.store.memory.ready(projects);
        for (let count = 0; count < breaks; count += 1) await turn();
        work(one);
        await reading;
        expect(everything(one.w.store.memory)).toEqual(fromDatabase(one.w.db));
      }
    }
  });
  it('forgets what it has read if cells were converted meanwhile', async () => {
    const { w } = unread();
    const reading = w.store.memory.ready(projects);
    await turn();
    w.db.prepare('UPDATE records SET cells = json_patch(cells, json_object(?, ?)) WHERE number = 1001 AND table_id = ?').run(p.name, 'Changed', projects);
    w.store.memory.schemaChanged(baseId, { tables: [projects], blank: new Set() });
    await reading;
    expect(everything(w.store.memory)).toEqual(fromDatabase(w.db));
  });
  it('says nothing about a table that does not exist', async () => {
    await expect(world().store.memory.ready('tblAAAAAAAAAAAAAA')).resolves.toBeUndefined();
  });
});
