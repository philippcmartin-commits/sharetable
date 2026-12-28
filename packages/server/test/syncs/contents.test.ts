import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { inTransaction } from '../../src/db/open.ts';
import { house } from './house.ts';
import type { House } from './house.ts';

describe('files in a copy', () => {
  it('are files of their own that go in both directions, and disappear on one side without the other', async () => {
    const h = await house();
    const { work, clients } = h;
    const files = await h.field(work.base, work.tasks, { name: 'Files', type: 'attachment', options: {} });
    const id = await work.add(work.tasks, { [work.name]: 'Poster' });
    const upload = async (base: string, tableId: string, record: string, field: string, content: string, name: string) => {
      const form = new FormData();
      form.append('file', new Blob([content], { type: 'application/pdf' }), name);
      return (await work.must('ada', 'POST', `${h.tableOf(base, tableId)}/records/${record}/fields/${field}/attachments`, form)).id as Id<'attachment'>;
    };
    const first = await upload(work.base, work.tasks, id, files, '%PDF-1.4 plan', 'Plan.pdf');
    await work.change(id, { [files]: [first] });
    const copy = await h.sync([work.name, files], { back: [files] });
    const there = copy.of(files);
    const shown = async (base: string, tableId: string, field: string) => ((await h.column(base, tableId, field))[0] ?? []) as { id: string; filename: string }[];
    const [own] = await shown(clients, copy.tableId, there);
    expect(own).toMatchObject({ filename: 'Plan.pdf' });
    expect(own!.id).not.toBe(first);
    const [row] = await h.rows(clients, copy.tableId);
    const second = await upload(clients, copy.tableId, row!.id, there, '%PDF-1.4 other', 'Other.pdf');
    await h.change(clients, copy.tableId, row!.id, { [there]: [own!.id, second] });
    await h.settled();
    expect((await shown(work.base, work.tasks, files)).map(({ filename }) => filename)).toEqual(['Plan.pdf', 'Other.pdf']);
    // The first one stays the same file, so nothing that leads to it breaks.
    expect((await shown(work.base, work.tasks, files))[0]!.id).toBe(first);
    const stored = work.db.prepare('SELECT storage_name FROM attachments').all().map((one) => String(one['storage_name']));
    expect(new Set(stored).size).toBe(4);
    for (const name of stored) expect(existsSync(join(work.folder, 'attachments', name.slice(0, 2), name)), name).toBe(true);
    expect(work.db.prepare('SELECT count(*) AS n FROM sync_files').get()).toEqual({ n: 0 });
    const known = work.db.prepare('SELECT uploaded_by FROM attachments a JOIN fields f ON f.id = a.field_id WHERE f.table_id = ? AND a.id = ?').get(copy.tableId, own!.id);
    expect(known?.['uploaded_by']).toBeNull();
    const before = h.events(work.tasks);
    await work.must('ada', 'POST', `${h.syncsOf(clients)}/${copy.id}/compare`);
    await h.settled();
    expect(h.events(work.tasks)).toBe(before);
  });
});

describe('a file that can not be put into its place', () => {
  /** A copy with one file, whose content did not get there. */
  const waiting = async (h: House) => {
    const { work, clients } = h;
    const files = await h.field(work.base, work.tasks, { name: 'Files', type: 'attachment', options: {} });
    const id = await work.add(work.tasks, { [work.name]: 'Poster' });
    const form = new FormData();
    form.append('file', new Blob(['%PDF-1.4 plan'], { type: 'application/pdf' }), 'Plan.pdf');
    const file = (await work.must('ada', 'POST', `${h.tableOf(work.base, work.tasks)}/records/${id}/fields/${files}/attachments`, form)).id;
    await work.change(id, { [files]: [file] });
    const copy = await h.sync([work.name, files]);
    const nameOf = (field: string) => String(work.db.prepare('SELECT storage_name FROM attachments WHERE field_id = ?').get(field)?.['storage_name']);
    const [from, to] = [nameOf(files), nameOf(copy.of(files))];
    const path = join(work.folder, 'attachments', to.slice(0, 2), to);
    rmSync(path);
    const wait = (source: string) => work.db.prepare('INSERT INTO sync_files (storage_name, from_name) VALUES (?, ?)').run(to, source);
    return { copy, clients, files, from, path, wait };
  };
  const left = (h: House) => Number(h.work.db.prepare('SELECT count(*) AS n FROM sync_files').get()?.['n']);
  it('lets only its own sync rest, and the others go on', async () => {
    const h = await house();
    const { work } = h;
    const { copy, clients, files, wait } = await waiting(h);
    const other = await h.sync([work.name, work.hours, files]);
    // Fails each time, as a disk would that can't write there.
    wait('not a name');
    for (let time = 0; time < 6; time += 1) { work.running.parts.syncs.tick(); await h.settled(); }
    expect(await h.view(copy.id)).toMatchObject({ state: 'paused', reason: 'problem' });
    expect(await h.view(other.id)).toMatchObject({ state: 'on' });
    await work.change((await h.rows(work.base, work.tasks))[0]!.id, { [work.hours]: 5 });
    await h.settled();
    expect(await h.column(clients, other.tableId, other.of(work.hours))).toEqual([5]);
  });
  it('still gets it after its sync has ended', async () => {
    const h = await house();
    const { copy, clients, from, path, wait } = await waiting(h);
    await h.work.must('ada', 'DELETE', `${h.syncsOf(clients)}/${copy.id}`);
    wait(from);
    h.work.running.parts.syncs.tick();
    await h.settled();
    expect(existsSync(path)).toBe(true);
    expect(left(h)).toBe(0);
  });
});

describe('5,000 records changed at once', () => {
  it('come along in pieces, and other people get their answers in between', async () => {
    const h = await house();
    const { work, clients } = h;
    const { store, syncs } = work.running.parts;
    const { db } = store;
    const [base, tasks] = [work.base as Id<'base'>, work.tasks as Id<'table'>];
    const ids = Array.from({ length: 5000 }, () => newId('record'));
    const add = db.prepare("INSERT INTO records (id, table_id, number, cells, computed, created_at, modified_at) VALUES (?, ?, ?, ?, '{}', 't', 't')");
    inTransaction(db, () => { ids.forEach((id, index) => { add.run(id, tasks, index + 1, JSON.stringify({ [work.name]: `Task ${index}` })); }); });
    const copy = await h.sync([work.name, work.hours]);
    const count = (field: string) => Number(db.prepare('SELECT count(json_extract(cells, ?)) AS n FROM records WHERE table_id = ?').get(`$.${field}`, copy.tableId)?.['n']);
    expect(count(copy.of(work.name))).toBe(5000);
    store.transaction(base, { userId: null, via: 'import' }, (stage) => { for (const id of ids) stage.setCell(tasks, id, work.hours, 3, true); }, () => undefined);
    let isBusy = true;
    const done = syncs.quiet().then(() => { isBusy = false; });
    // How long each one waits depends on the computer. `measure.ts` has numbers.
    let between = 0;
    while (isBusy) { await work.must('ada', 'GET', `/bases/${clients}`); if (isBusy) between += 1; }
    await done;
    expect(count(copy.of(work.hours))).toBe(5000);
    expect(between).toBeGreaterThan(3);
  }, 60_000);
});
