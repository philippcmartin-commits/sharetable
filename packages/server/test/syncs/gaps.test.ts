import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { beforeAll, describe, expect, it } from 'vitest';
import { settleRestored } from '../../src/data/backups/restored.ts';
import { removeOldEvents } from '../../src/data/records/oldEvents.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

let h: House;
let copy: Copy;
let name: string;
beforeAll(async () => {
  h = await house();
  for (const title of ['One', 'Two', 'Three']) await h.work.add(h.work.tasks, { [h.work.name]: title });
  copy = await h.sync([h.work.name, h.work.notes], { back: [h.work.name, h.work.notes], mayCreate: true, mayDelete: true });
  name = copy.of(h.work.name);
});
const both = async () => [await h.column(h.work.base, h.work.tasks, h.work.name), await h.column(h.clients, copy.tableId, name)];
const resume = () => h.work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${copy.id}/resume`);
const pause = () => h.work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${copy.id}/pause`);
const rowAt = async (base: string, tableId: string, title: string, field: string) => (await h.rows(base, tableId)).find((row) => row.fields[field] === title)!.id;

describe('a sync that missed something', () => {
  it('brings both sides together after a pause; the source wins where both changed', async () => {
    const { work, clients } = h;
    await pause();
    await work.change(await rowAt(work.base, work.tasks, 'One', work.name), { [work.name]: 'One of the source' });
    await h.change(clients, copy.tableId, await rowAt(clients, copy.tableId, 'One', name), { [name]: 'One of the copy', [copy.of(work.notes)]: 'Note of the copy' });
    await h.change(clients, copy.tableId, await rowAt(clients, copy.tableId, 'Two', name), { [name]: 'Two of the copy' });
    await h.settled();
    expect((await both())[1]).toEqual(['One of the copy', 'Two of the copy', 'Three']);
    await resume();
    await h.settled();
    expect(await both()).toEqual([['One of the source', 'Two of the copy', 'Three'], ['One of the source', 'Two of the copy', 'Three']]);
    expect(await h.column(work.base, work.tasks, work.notes)).toContain('Note of the copy');
    expect((await h.log(copy.id)).filter(({ kind }) => kind === 'conflict')).toHaveLength(1);
  });
  it('catches up after the server was off, whatever was saved meanwhile without it', async () => {
    const { work, clients } = h;
    await pause();
    await work.add(work.tasks, { [work.name]: 'While off' });
    await h.trash(clients, copy.tableId, [await rowAt(clients, copy.tableId, 'Three', name)]);
    await h.settled();
    // As if the server had been stopped between saving and the round.
    await work.restart(() => { const db = new DatabaseSync(join(work.folder, 'sharetable.db')); db.exec("UPDATE syncs SET state = 'on', reason = NULL"); db.close(); });
    await h.settled();
    expect(await both()).toEqual([['One of the source', 'Two of the copy', 'While off'], ['One of the source', 'Two of the copy', 'While off']]);
  });
  it('compares everything when the history it had not read is gone, and only then', async () => {
    const { work } = h;
    const asked = () => Number(work.db.prepare('SELECT compare_all AS n FROM syncs WHERE id = ?').get(copy.id)?.['n']);
    // Read everything: nothing was missed.
    work.running.parts.syncs.tick();
    await h.settled();
    work.running.parts.syncs.tick();
    await h.settled();
    await removeOldEvents(work.db, work.clock.ms + 60_000, 0);
    expect(asked()).toBe(0);
    await pause();
    await work.change(await rowAt(work.base, work.tasks, 'While off', work.name), { [work.name]: 'Forgotten' });
    await h.settled();
    await removeOldEvents(work.db, work.clock.ms + 60_000, 0);
    expect(asked()).toBeGreaterThan(0);
    await resume();
    await h.settled();
    expect((await both())[1]).toContain('Forgotten');
  });
  it('compares everything in a restored installation, but only when somebody lets it go on', async () => {
    const { work } = h;
    await work.restart(() => {
      const file = join(work.folder, 'sharetable.db');
      const db = new DatabaseSync(file);
      // Not one event says it.
      db.prepare('UPDATE records SET cells = json_set(cells, ?, ?) WHERE table_id = ? AND json_extract(cells, ?) = ?').run(`$.${work.name}`, 'Changed in the copy of everything', work.tasks, `$.${work.name}`, 'Forgotten');
      db.close();
      settleRestored(file, { copyFrom: '2026-12-14T09:00:00.000Z', at: '2026-12-14T09:30:00.000Z', opensSealed: () => true });
    });
    await h.settled();
    const titles = () => work.db.prepare('SELECT json_extract(cells, ?) AS title FROM records WHERE table_id = ? AND deleted_at IS NULL ORDER BY number').all(`$.${name}`, copy.tableId).map(({ title }) => title);
    expect(titles()).toContain('Forgotten');
    work.db.exec("UPDATE installation SET released_at = '2026-12-14T10:00:00.000Z'");
    work.running.parts.syncs.tick();
    await h.settled();
    expect(titles()).toContain('Changed in the copy of everything');
  });
});

describe('a copy that is not finished', () => {
  it('goes on where the server stopped, and no record is there twice', async () => {
    const own = await house();
    const { work, clients } = own;
    for (let at = 0; at < 30; at += 1) await work.must('ada', 'POST', `${own.tableOf(work.base, work.tasks)}/records`, { records: Array.from({ length: 50 }, (_, nr) => ({ fields: { [work.name]: `Task ${at * 50 + nr}` } })) });
    const made = await work.must('ada', 'POST', own.syncsOf(clients), { sourceTableId: work.tasks, fields: [{ fieldId: work.name }] });
    const count = () => Number(work.db.prepare('SELECT count(*) AS n FROM records WHERE table_id = ?').get(made.tableId)?.['n']);
    while (count() === 0) await new Promise((done) => { setImmediate(done); });
    let before = 0;
    await work.restart(() => { const db = new DatabaseSync(join(work.folder, 'sharetable.db')); before = Number(db.prepare('SELECT count(*) AS n FROM records WHERE table_id = ?').get(made.tableId)?.['n']); db.close(); });
    expect(before).toBeGreaterThan(0);
    expect(before).toBeLessThan(1500);
    await own.settled();
    expect(count()).toBe(1500);
    expect(new Set(work.db.prepare('SELECT json_extract(cells, ?) AS title FROM records WHERE table_id = ?').all(`$.${own.copyOf(made).of(work.name)}`, made.tableId).map(({ title }) => title)).size).toBe(1500);
  });
});
