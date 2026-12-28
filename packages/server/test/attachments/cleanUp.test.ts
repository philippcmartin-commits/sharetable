import { mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { WAITING_HOURS, removeUnusedFiles } from '../../src/data/attachments/cleanUp.ts';
import { deleteRecords, restoreRecords } from '../../src/data/records/write.ts';
import { p, tables } from '../records/fixture.ts';
import { PNG, fileWorld, sent } from './fixture.ts';
import type { FileWorld } from './fixture.ts';

const { projects } = tables;
const HOUR = 3_600_000, DAY = 24 * HOUR;
const clean = (w: FileWorld) => removeUnusedFiles({ db: w.db, files: w.context.files, nowMs: w.clock.ms, keepDays: 30 });
async function withFile() {
  const w = fileWorld();
  const [house = 'recX'] = w.create(projects, {});
  return { w, house, file: await w.upload(house) } as const;
}
/** A file on the disk that the database knows nothing about. */
function stray(w: FileWorld, name: string, ageMs: number): void {
  mkdirSync(join(w.root, name.slice(0, 2)), { recursive: true });
  const path = join(w.root, name.slice(0, 2), name);
  writeFileSync(path, 'x');
  utimesSync(path, new Date(w.clock.ms - ageMs), new Date(w.clock.ms - ageMs));
}

describe('a file taken out of its cell', () => {
  it('stays for 30 days, then row and file go', async () => {
    const { w, house, file } = await withFile();
    const kept = await w.upload(house);
    w.update(projects, house, { [p.files]: [kept] });
    expect(await clean(w)).toEqual({ removed: 0, failed: 0 });
    w.clock.ms += 30 * DAY;
    await clean(w);
    expect(w.rows()).toHaveLength(2);
    w.clock.ms += 1;
    expect(await clean(w)).toEqual({ removed: 1, failed: 0 });
    expect(w.rows().map((row) => row['id'])).toEqual([kept]);
    expect(w.onDisk()).toEqual([w.rows()[0]?.['storage_name']]);
    expect(() => w.update(projects, house, { [p.files]: [kept, file] })).toThrow('This file does not exist');
  });
  it('starts over when undo brings it back', async () => {
    const { w, house, file } = await withFile();
    w.update(projects, house, { [p.files]: null });
    await clean(w);
    w.clock.ms += 20 * DAY;
    w.update(projects, house, { [p.files]: [file] });
    await clean(w);
    w.update(projects, house, { [p.files]: null });
    w.clock.ms += 20 * DAY;
    await clean(w);
    w.update(projects, house, { [p.files]: [file] });
    w.clock.ms += 300 * DAY;
    await clean(w);
    expect(await w.read(house, file)).toBe(PNG);
  });
  it('never goes if it came back just before the job', async () => {
    const { w, house, file } = await withFile();
    w.update(projects, house, { [p.files]: null });
    await clean(w);
    w.clock.ms += 60 * DAY;
    w.update(projects, house, { [p.files]: [file] });
    await clean(w);
    expect(await w.read(house, file)).toBe(PNG);
  });
});

describe('the trash', () => {
  it('keeps the files of records and fields as long as they are in it', async () => {
    const { w, house, file } = await withFile();
    const [garden = 'recX'] = w.create(projects, {});
    const other = await w.upload(garden);
    deleteRecords(w.store, w.all, { tableId: projects, ids: [house] });
    w.db.prepare("UPDATE fields SET deleted_at = 't' WHERE id = ?").run(p.files);
    w.store.memory.schemaChanged(w.store.memory.baseOf(projects) ?? 'appX');
    w.update(projects, garden, { [p.name]: 'Changed while the field was away' });
    for (let month = 0; month < 3; month += 1) { await clean(w); w.clock.ms += 40 * DAY; }
    w.db.prepare('UPDATE fields SET deleted_at = NULL WHERE id = ?').run(p.files);
    w.store.memory.schemaChanged(w.store.memory.baseOf(projects) ?? 'appX');
    restoreRecords(w.store, w.all, { tableId: projects, ids: [house] });
    expect([await w.read(house, file), await w.read(garden, other)]).toEqual([PNG, PNG]);
  });
  it('gives the files free once a record is removed for good', async () => {
    const { w, house } = await withFile();
    const [garden = 'recX'] = w.create(projects, {});
    await w.upload(garden);
    w.db.prepare('DELETE FROM records WHERE id = ?').run(house);
    expect(w.rows()).toHaveLength(1);
    // The files were written now, whatever the clock of the test says.
    w.clock.ms = Date.now() + 25 * HOUR;
    expect(await clean(w)).toEqual({ removed: 1, failed: 0 });
    expect(w.onDisk()).toEqual([w.rows()[0]?.['storage_name']]);
  });
});

describe('leftovers', () => {
  it('waiting files go after some hours', async () => {
    const { w, file } = await withFile();
    await w.wait();
    w.clock.ms += WAITING_HOURS * HOUR;
    await clean(w);
    expect(w.rows()).toHaveLength(2);
    w.clock.ms += 1;
    expect(await clean(w)).toEqual({ removed: 1, failed: 0 });
    expect(w.rows().map((row) => row['id'])).toEqual([file]);
    expect(w.onDisk()).toHaveLength(1);
  });
  it('files without a row go after a day, also unfinished ones, and nothing that is not ours', async () => {
    const { w } = await withFile();
    const [old, fresh, broken] = ['a'.repeat(64), 'b'.repeat(64), `${'c'.repeat(64)}.part`];
    stray(w, old, 25 * HOUR); stray(w, broken, 25 * HOUR); stray(w, fresh, 23 * HOUR); stray(w, 'dd-notes.txt', 90 * DAY);
    writeFileSync(join(w.root, 'desktop.ini'), 'x');
    expect(await clean(w)).toEqual({ removed: 2, failed: 0 });
    expect(w.onDisk().sort()).toEqual([String(w.rows()[0]?.['storage_name']), fresh, 'dd-notes.txt', 'desktop.ini'].sort());
  });
  it('files stay if the database has no attachment at all', async () => {
    const w = fileWorld();
    stray(w, 'a'.repeat(64), 90 * DAY);
    await clean(w);
    expect(w.onDisk()).toHaveLength(1);
  });
  it('an upload that runs at the same time is not touched', async () => {
    const { w, house } = await withFile();
    const file = await w.upload(house, async () => ({ filename: 'a', content: (async function* slow() { yield Buffer.from('one'); await clean(w); yield Buffer.from(' two'); await clean(w); })() }));
    await clean(w);
    expect(await w.read(house, file)).toBe('one two');
  });
  it('goes through more files than fit into one step', async () => {
    const { w, house } = await withFile();
    const [name] = w.rows().map((row) => String(row['storage_name']));
    const add = w.db.prepare("INSERT INTO attachments (id, record_id, field_id, storage_name, filename, media_type, size, sha256, uploaded_at) VALUES (?, ?, ?, ?, 'a', 'x', 1, 'x', 't')");
    // More than SLICE, and no more, because removing takes time also for files that aren't there.
    for (let count = 0; count < 210; count += 1) add.run(`att${String(count).padStart(14, '0')}` satisfies Id<'attachment'>, house, p.files, String(count).padStart(64, '0'));
    await clean(w);
    w.clock.ms += 31 * DAY;
    expect((await clean(w)).removed).toBe(210);
    expect(w.rows().map((row) => row['storage_name'])).toEqual([name]);
  });
  it('one file that cannot be removed does not stop the others', async () => {
    const { w, house } = await withFile();
    await w.upload(house, sent('b'));
    w.update(projects, house, { [p.files]: null });
    await clean(w);
    w.clock.ms += 31 * DAY;
    const { remove } = w.context.files;
    let calls = 0;
    w.context.files.remove = async (name) => { calls += 1; if (calls === 1) throw new Error('in use'); await remove.call(w.context.files, name); };
    expect(await clean(w)).toEqual({ removed: 1, failed: 1 });
    expect(w.onDisk()).toHaveLength(1);
  });
});
