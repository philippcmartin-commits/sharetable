import { cpSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Id, MovePhase } from '@sharetable/shared';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ArrivingFiles } from '../../src/data/moving/unpack/files.ts';
import { Progress } from '../../src/data/moving/progress.ts';
import type { Database } from '../../src/db/open.ts';
import { dataFolder, startIn } from '../app/client.ts';
import { fullBase } from './full.ts';
import type { Full } from './full.ts';
import { filesIn, packed } from './parcels.ts';

const PHASES: MovePhase[] = ['tables', 'records', 'links', 'results', 'views', 'comparing'];
let s: Full;
let folder: string;
beforeAll(async () => {
  s = await fullBase();
  ({ folder } = await packed(s.db, s.base as Id<'base'>, join(s.folder, 'attachments')));
}, 30_000);
afterEach(() => { vi.restoreAllMocks(); });

/** Everything in the database but the list of moves, and all files. */
const all = (db: Database, data: string): object => ({
  files: filesIn(join(data, 'attachments')).sort(),
  ...Object.fromEntries(db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('moves', 'sessions', 'audit_log')").all().map(({ name }) => [name, db.prepare(`SELECT * FROM ${name}`).all()])),
});
/** How a folder is copied while the server runs. SQLite locks `-shm` for moments, which Windows calls busy, and makes it anew from the log after a crash. */
const AS_IT_IS = { recursive: true, filter: (path: string): boolean => basename(path) !== 'lock' && !path.endsWith('.db-shm') };
const start = () => s.running.parts.moving.unpack({ from: folder, workspaceId: s.workspaceId as Id<'workspace'>, userId: s.ada, name: 'Half', people: { match: 'names' }, need: () => undefined });
/** Calls `then` when a phase begins, or when its first records are done. */
function at(phase: MovePhase, inside: boolean, then: (progress: Progress) => void): void {
  const [begin, add] = [Progress.prototype.begin, Progress.prototype.add];
  let isNow = false;
  vi.spyOn(Progress.prototype, 'begin').mockImplementation(function (this: Progress, next, total) { begin.call(this, next, total); isNow = next === phase; if (isNow && !inside) then(this); });
  vi.spyOn(Progress.prototype, 'add').mockImplementation(function (this: Progress, count) { add.call(this, count); if (isNow && inside) { isNow = false; then(this); } });
}
const steps = PHASES.flatMap((phase) => (phase === 'tables' || phase === 'views' ? [[phase, false]] : [[phase, false], [phase, true]]) as [MovePhase, boolean][]);

describe('work that does not come to its end leaves nothing', () => {
  it.each(steps)('stopped at %s (inside: %s)', async (phase, inside) => {
    const before = all(s.db, s.folder);
    at(phase, inside, (progress) => { progress.stop(); });
    expect(await start().done).toBe('stopped');
    expect(all(s.db, s.folder)).toEqual(before);
  });
  it.each(steps)('an error at %s (inside: %s)', async (phase, inside) => {
    const before = all(s.db, s.folder);
    at(phase, inside, () => { throw new Error('Something broke'); });
    expect(await start().done).toBe('serverError');
    expect(all(s.db, s.folder)).toEqual(before);
  });
  // A file is on the disk before a row names it.
  it('an error or a crash between a file and its row', async () => {
    const before = all(s.db, s.folder);
    const count = filesIn(join(s.folder, 'attachments')).length;
    const crashed = dataFolder();
    const { copy } = ArrivingFiles.prototype;
    vi.spyOn(ArrivingFiles.prototype, 'copy').mockImplementation(async function (this: ArrivingFiles, file) {
      await copy.call(this, file);
      cpSync(s.folder, crashed, AS_IT_IS);
      throw new Error('Something broke');
    });
    expect(await start().done).toBe('serverError');
    expect(all(s.db, s.folder)).toEqual(before);
    expect(filesIn(join(crashed, 'attachments'))).toHaveLength(count + 1);
    const again = await startIn(crashed, { clock: () => s.clock.ms });
    expect(all(again.parts.store.db, crashed)).toEqual(before);
    await again.stop();
  });
  it('an error at the very end', async () => {
    const before = all(s.db, s.folder);
    s.db.exec("CREATE TRIGGER broken BEFORE UPDATE ON moves WHEN NEW.status = 'ready' BEGIN SELECT RAISE(ABORT, 'disk is full'); END");
    expect(await start().done).toBe('serverError');
    s.db.exec('DROP TRIGGER broken');
    expect(all(s.db, s.folder)).toEqual(before);
  });
  // The folder as it is on the disk at this moment is what a crash leaves behind.
  it.each(steps)('a crash at %s (inside: %s)', async (phase, inside) => {
    const before = all(s.db, s.folder);
    const crashed = dataFolder();
    let rows: unknown;
    at(phase, inside, (progress) => {
      cpSync(s.folder, crashed, AS_IT_IS);
      rows = s.db.prepare('SELECT count(*) AS n FROM bases WHERE arriving = 1').get();
      progress.stop();
    });
    await start().done;
    expect(rows).toEqual({ n: phase === 'tables' ? 0 : 1 });
    const again = await startIn(crashed, { clock: () => s.clock.ms });
    const { db } = again.parts.store;
    expect(all(db, crashed)).toEqual(before);
    expect(db.prepare("SELECT count(*) AS n FROM moves WHERE status IN ('waiting', 'running')").get()).toEqual({ n: 0 });
    await again.stop();
  });
  it('a crash while a snapshot is written', async () => {
    const crashed = dataFolder();
    at('reading', true, () => { cpSync(s.folder, crashed, AS_IT_IS); });
    await s.must('ada', 'POST', `${s.inBase}/snapshots`, { name: 'Now' });
    await s.running.parts.moving.settled();
    expect(s.db.prepare('SELECT status, problem FROM moves ORDER BY seq DESC LIMIT 1').get()).toEqual({ status: 'ready', problem: null });
    expect(readdirSync(join(crashed, 'snapshots'))).toEqual([expect.stringMatching(/\.part$/)]);
    const again = await startIn(crashed, { clock: () => s.clock.ms });
    expect(readdirSync(join(crashed, 'snapshots'))).toEqual([]);
    expect(again.parts.store.db.prepare('SELECT status FROM moves ORDER BY seq DESC LIMIT 1').get()).toEqual({ status: 'stopped' });
    await again.stop();
  });
  it('a server that is told to stop', async () => {
    const before = all(s.db, s.folder);
    at('links', false, () => { void s.running.parts.moving.close(); });
    expect(await start().done).toBe('stopped');
    expect(all(s.db, s.folder)).toEqual(before);
    expect(() => start()).toThrow('about to stop');
  });
});
