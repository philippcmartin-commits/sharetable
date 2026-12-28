import { mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { recoverExports, removeOldExports } from '../../src/data/exports/cleanUp.ts';
import type { Interrupted } from '../../src/data/exports/cleanUp.ts';
import { EXPORTS_AT_ONCE } from '../../src/data/exports/exports.ts';
import { p, refusal, tables, users } from '../records/fixture.ts';
import { ada, ben, exportWorld, exporter } from './fixture.ts';
import type { ExportWorld } from './fixture.ts';

const { projects } = tables;
const HOUR = 3_600_000;
const person = (w: ExportWorld, name: string) => {
  const userId = newId('user');
  w.db.prepare("INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?, ?, ?, 'x', 'active', 't')").run(userId, name, name);
  return exporter({ userId });
};
function onDisk(w: ExportWorld, name: string, ageMs: number): void {
  mkdirSync(join(w.root, name.slice(0, 2)), { recursive: true });
  const path = join(w.root, name.slice(0, 2), name);
  writeFileSync(path, 'x');
  utimesSync(path, new Date(w.clock.ms - ageMs), new Date(w.clock.ms - ageMs));
}

describe('at the same time', () => {
  it('one per person and a few in total, and the next one after that', async () => {
    const w = exportWorld();
    w.begin(ada);
    expect(() => w.begin(ada)).toThrow(refusal('alreadyRunning'));
    w.begin(ben);
    for (let count = 2; count < EXPORTS_AT_ONCE; count += 1) w.begin(person(w, `P${count}`));
    const late = person(w, 'Late');
    expect(() => w.begin(late)).toThrow(refusal('busy'));
    expect(w.rows()).toHaveLength(EXPORTS_AT_ONCE);
    await w.exports.settled();
    w.begin(late);
    w.begin(ada);
    await w.exports.settled();
    expect(w.results.every((result) => 'records' in result)).toBe(true);
  });
  it('a large one gives others their turn, who can save meanwhile', async () => {
    const w = exportWorld();
    w.create(projects, ...Array.from({ length: 5000 }, (_, at) => ({ [p.name]: `${at} ${'long, '.repeat(200)}`, [p.budget]: at })));
    let [gates, turns, isOn] = [0, 0, true];
    const look = (): void => { turns += 1; if (isOn) setImmediate(look); };
    setImmediate(look);
    const id = w.begin(() => { gates += 1; return ada; });
    await w.exports.settled();
    isOn = false;
    expect(gates).toBeGreaterThan(4);
    expect(turns).toBeGreaterThan(gates - 3);
    expect((await w.text(id)).split('\r\n')).toHaveLength(5002);
  });
});

describe('the storage', () => {
  it('takes no more than attachments and other exports leave, and a file that gets too large is removed', async () => {
    const w = exportWorld();
    w.create(projects, { [p.name]: 'x'.repeat(5000) });
    const id = w.begin();
    await w.exports.settled();
    const { size } = w.state(id);
    w.db.prepare("INSERT INTO attachments (id, field_id, storage_name, filename, media_type, size, sha256, uploaded_at) VALUES ('att1', ?, 's', 'a', 'x', 1000, 'h', 't')").run(p.files);
    w.storage.storageBytes = 1000 + 2 * Number(size) - 1;
    const tooMuch = w.begin();
    await w.exports.settled();
    expect(w.state(tooMuch)).toMatchObject({ status: 'failed', problem: 'tooLarge', records: null, size: null });
    expect([w.onDisk().length, w.problems]).toEqual([1, []]);
    w.storage.storageBytes += 1;
    const fits = w.begin();
    await w.exports.settled();
    expect(w.state(fits).status).toBe('ready');
    expect(() => w.begin()).toThrow(refusal('tooLarge'));
    expect(w.rows()).toHaveLength(3);
  });
  it('is shared by exports that run together', async () => {
    const w = exportWorld();
    w.create(projects, { [p.name]: 'x'.repeat(5000) });
    w.storage.storageBytes = 8000;
    w.begin(ada);
    w.begin(ben);
    await w.exports.settled();
    expect(w.rows().map((row) => row['status']).sort()).not.toEqual(['ready', 'ready']);
    expect(w.rows().reduce((sum, row) => sum + Number(row['size']), 0)).toBeLessThanOrEqual(8000);
  });
});

it('one that finishes counts for another that is still running', async () => {
  const w = exportWorld();
  w.create(projects, { [p.name]: 'x'.repeat(5000) });
  w.storage.storageBytes = 8000;
  const { save } = w.files;
  const first = Promise.withResolvers<void>();
  let saves = 0;
  w.files.save = async (...args) => { saves += 1; if (saves === 2) await first.promise; const saved = await save.apply(w.files, args); setImmediate(first.resolve); return saved; };
  w.begin(ada);
  w.begin(ben);
  await w.exports.settled();
  expect(w.results).toMatchObject([{ records: 1 }, { failed: true, reason: 'tooLarge' }]);
});
it('tables are given free again after every end, also after a refusal', async () => {
  const w = exportWorld();
  const { look } = w.store;
  let held = 0;
  w.store.look = (id) => { const { stage, release } = look.call(w.store, id); held += 1; return { stage, release: () => { held -= 1; release(); } }; };
  w.begin();
  expect(held).toBe(1);
  expect(() => w.begin()).toThrow(refusal('alreadyRunning'));
  expect(held).toBe(1);
  await w.exports.settled();
  expect(held).toBe(0);
});

describe('the end of an export', () => {
  it('is told inside the transaction: if that fails there is no export, and later ones still work', async () => {
    const w = exportWorld();
    let told = 0;
    const { id } = w.exports.start(() => ada, { tableId: projects, viewId: null, markFormulas: true, separator: ',', asShown: false }, (result) => {
      told += 1;
      expect(w.db.isTransaction).toBe(true);
      if ('records' in result) throw new Error('The audit log is broken');
    });
    await w.exports.settled();
    expect([told, w.state(id).problem, w.onDisk(), w.problems]).toEqual([2, 'serverError', [], [expect.objectContaining({ message: 'The audit log is broken' })]]);
    w.exports.start(() => ada, { tableId: projects, viewId: null, markFormulas: true, separator: ',', asShown: false }, () => { throw new Error('always'); });
    await w.exports.settled();
    expect(w.problems).toHaveLength(3);
    expect(await w.table()).toHaveLength(1);
  });
  it('has no file if its table was removed for good meanwhile', async () => {
    const w = exportWorld();
    let calls = 0;
    w.begin(() => { calls += 1; if (calls === 2) w.db.exec('DELETE FROM exports'); return ada; });
    w.create(projects, {});
    await w.exports.settled();
    expect([w.onDisk(), w.results]).toEqual([[], [expect.objectContaining({ failed: true, reason: 'changed' })]]);
  });
  it('comes early when the server closes, and nothing starts afterwards', async () => {
    const w = exportWorld();
    w.create(projects, {});
    const id = w.begin();
    await w.exports.close();
    expect([w.state(id).problem, w.onDisk(), w.results.length]).toEqual(['stopped', [], 1]);
    expect(() => w.begin()).toThrow(refusal('busy'));
  });
});

describe('after a sudden stop', () => {
  it('running exports have failed, half files go, finished ones stay', async () => {
    const w = exportWorld();
    const done = w.begin();
    await w.exports.settled();
    const [kept = ''] = w.onDisk();
    const cut = newId('export');
    w.db.prepare(`INSERT INTO exports (id, table_id, user_id, filename, status, field_ids, rights, created_at, expires_at) VALUES (?, ?, ?, 'a.csv', 'running', '[]', 'r', 't', '2027')`).run(cut, projects, users.ben);
    onDisk(w, `${'a'.repeat(64)}.part`, 0);
    onDisk(w, 'b'.repeat(64), 0);
    await expect(w.text(cut, ben)).rejects.toThrow(refusal('conflict'));
    const found: Interrupted[] = [];
    await recoverExports({ store: w.store, files: w.files }, (one) => found.push(one));
    expect(found).toEqual([{ exportId: cut, tableId: projects, viewId: null, userId: users.ben }]);
    expect(w.state(cut, ben)).toMatchObject({ status: 'failed', problem: 'stopped' });
    expect(w.onDisk()).toEqual([kept]);
    expect(await w.text(done)).toContain('name');
    await recoverExports({ store: w.store, files: w.files }, (one) => found.push(one));
    expect(found).toHaveLength(1);
  });
});

describe('the hourly job', () => {
  const clean = (w: ExportWorld) => removeOldExports({ store: w.store, files: w.files });
  it('removes what has expired with its file, and nothing before', async () => {
    const w = exportWorld();
    w.begin();
    await w.exports.settled();
    w.clock.ms += 12 * HOUR;
    w.begin();
    await w.exports.settled();
    w.clock.ms += 12 * HOUR - 1;
    expect(await clean(w)).toEqual({ removed: 0, failed: 0 });
    w.clock.ms += 1;
    expect(await clean(w)).toEqual({ removed: 1, failed: 0 });
    expect(w.onDisk()).toEqual(w.rows().map((row) => row['storage_name']));
    expect(w.rows()).toHaveLength(1);
  });
  it('removes failed ones too, and files without a row after a day, but nothing that is not ours', async () => {
    const w = exportWorld();
    const [old, fresh, half] = ['a'.repeat(64), 'b'.repeat(64), `${'c'.repeat(64)}.part`];
    onDisk(w, old, 25 * HOUR); onDisk(w, half, 25 * HOUR); onDisk(w, fresh, 23 * HOUR);
    writeFileSync(join(w.root, 'desktop.ini'), 'x');
    w.db.prepare(`INSERT INTO exports (id, table_id, user_id, filename, status, problem, field_ids, rights, created_at, expires_at) VALUES ('exp1', ?, ?, 'a', 'failed', 'stopped', '[]', 'r', 't', '2026-01-01')`).run(projects, users.ada);
    expect(await clean(w)).toEqual({ removed: 3, failed: 0 });
    expect([w.onDisk().sort(), w.rows()]).toEqual([[fresh, 'desktop.ini'].sort(), []]);
  });
  it('does not touch one that is being written', async () => {
    const w = exportWorld();
    w.db.prepare(`INSERT INTO exports (id, table_id, user_id, filename, status, field_ids, rights, created_at, expires_at) VALUES ('exp1', ?, ?, 'a', 'running', '[]', 'r', 't', '2026-01-01')`).run(projects, users.ben);
    const { save } = w.files;
    let seen: string[] = [];
    w.files.save = async (content, ...rest) => save.call(w.files, (async function* watched() {
      for await (const part of content) {
        yield part;
        // The disk makes the file a moment later.
        await vi.waitUntil(() => w.onDisk().length > 0, 10_000);
        await clean(w);
        seen = w.onDisk();
      }
    })(), ...rest);
    const id: Id<'export'> = w.begin();
    await w.exports.settled();
    expect(seen).toEqual([expect.stringMatching(/\.part$/)]);
    expect(w.state(id).status).toBe('ready');
    expect(w.rows()).toHaveLength(2);
  });
  it('a person keeps the ten newest, whatever others have', async () => {
    const w = exportWorld();
    const others = w.begin(ben);
    await w.exports.settled();
    const own: Id<'export'>[] = [];
    for (let count = 0; count < 12; count++) { own.push(w.begin()); await w.exports.settled(); }
    expect(w.rows().map((row) => row['id']).sort()).toEqual([others, ...own.slice(2)].sort());
    expect(w.onDisk()).toHaveLength(11);
    expect(() => w.state(own[1]!)).toThrow('does not exist');
    expect(w.state(own[2]!).status).toBe('ready');
  });
  it('keeps the row of a file it could not remove, and tries again', async () => {
    const w = exportWorld();
    w.begin();
    await w.exports.settled();
    w.clock.ms += 25 * HOUR;
    const { remove } = w.files;
    w.files.remove = async () => { throw new Error('in use'); };
    expect(await clean(w)).toEqual({ removed: 0, failed: 1 });
    expect(w.rows()).toHaveLength(1);
    w.files.remove = remove;
    expect(await clean(w)).toEqual({ removed: 1, failed: 0 });
    expect([w.rows(), w.onDisk()]).toEqual([[], []]);
  });
});
