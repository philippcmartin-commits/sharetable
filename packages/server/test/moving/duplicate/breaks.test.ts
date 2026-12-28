import { cpSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Id, MovePhase } from '@sharetable/shared';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { CopiedFiles } from '../../../src/data/moving/duplicate/files.ts';
import { Pace } from '../../../src/data/moving/pace.ts';
import { Progress } from '../../../src/data/moving/progress.ts';
import type { Database } from '../../../src/db/open.ts';
import { dataFolder, startIn } from '../../app/client.ts';
import { refused } from '../../automationApi/office.ts';
import { fullBase } from '../full.ts';
import type { Full } from '../full.ts';
import { filesIn } from '../parcels.ts';
import { copying } from './copying.ts';

let s: Full;
let c: ReturnType<typeof copying>;
beforeAll(async () => { s = await fullBase(); c = copying(s); }, 30_000);
afterEach(() => { vi.restoreAllMocks(); s.db.exec('DROP TRIGGER IF EXISTS broken'); });

/** Everything in the database but the list of moves, and all files. */
const all = (db: Database, data: string): object => ({
  files: filesIn(join(data, 'attachments')).sort(),
  ...Object.fromEntries(db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('moves', 'sessions', 'audit_log', 'known_devices', 'rate_limits')").all()
    .map(({ name }) => [name, db.prepare(`SELECT * FROM ${name}`).all().map((row) => JSON.stringify(row)).sort()])),
});
/** The folder as it is on the disk at this moment is what a crash leaves behind. */
const AS_IT_IS = { recursive: true, filter: (path: string): boolean => basename(path) !== 'lock' && !path.endsWith('.db-shm') };
/** Calls `then` when a phase begins. */
function at(phase: MovePhase, then: (progress: Progress) => void): void {
  const { begin } = Progress.prototype;
  vi.spyOn(Progress.prototype, 'begin').mockImplementation(function (this: Progress, next, total) { begin.call(this, next, total); if (next === phase) then(this); });
}
/** Calls `then` when the first records with files are saved, and their files not yet. */
function atFiles(then: () => void): void {
  const { settle } = CopiedFiles.prototype;
  vi.spyOn(CopiedFiles.prototype, 'settle').mockImplementationOnce(async function (this: CopiedFiles) { then(); await settle.call(this); });
}
async function lookAgain(folder: string): Promise<object> {
  const again = await startIn(folder, { clock: () => s.clock.ms });
  const { db } = again.parts.store;
  await again.parts.moving.settled();
  expect(db.prepare("SELECT count(*) AS n FROM moves WHERE status IN ('waiting', 'running')").get()).toEqual({ n: 0 });
  const found = all(db, folder);
  await again.stop();
  return found;
}
const ended = async (): Promise<unknown> => { const { status, problem } = await c.finished('ada', await c.start(s.things)); return problem ?? status; };
const field = (id: string) => s.send('ada', 'POST', `${s.inBase}/tables/${s.things}/fields/${id}/duplicate`, {});
const PHASES: MovePhase[] = ['tables', 'records', 'links', 'views'];

describe('a copy of a table that does not come to its end leaves nothing', () => {
  // After `views` begins everything happens in one go, so there is nothing left to stop.
  it.each(PHASES.slice(0, 3))('stopped at %s', async (phase) => {
    const before = all(s.db, s.folder);
    at(phase, (progress) => { progress.stop(); });
    expect(await ended()).toBe('stopped');
    expect(all(s.db, s.folder)).toEqual(before);
  });
  it.each(PHASES)('an error at %s', async (phase) => {
    const before = all(s.db, s.folder);
    at(phase, () => { throw new Error('Something broke'); });
    expect(await ended()).toBe('serverError');
    expect(all(s.db, s.folder)).toEqual(before);
  });
  it.each(PHASES)('a crash at %s', async (phase) => {
    const before = all(s.db, s.folder);
    const crashed = dataFolder();
    at(phase, (progress) => { cpSync(s.folder, crashed, AS_IT_IS); if (phase !== 'views') progress.stop(); else throw new Error('Something broke'); });
    await ended();
    expect(await lookAgain(crashed)).toEqual(before);
  });
  it('a crash between the rows of files and the files', async () => {
    const before = all(s.db, s.folder);
    const crashed = dataFolder();
    atFiles(() => { cpSync(s.folder, crashed, AS_IT_IS); throw new Error('Something broke'); });
    expect(await ended()).toBe('serverError');
    expect(all(s.db, s.folder)).toEqual(before);
    expect(await lookAgain(crashed)).toEqual(before);
  });
  it('an error at the very end, when the table is already in its base', async () => {
    const before = all(s.db, s.folder);
    s.db.exec("CREATE TRIGGER broken BEFORE UPDATE ON moves WHEN NEW.status = 'ready' BEGIN SELECT RAISE(ABORT, 'disk is full'); END");
    expect(await ended()).toBe('serverError');
    expect(all(s.db, s.folder)).toEqual(before);
    expect((await s.must('ada', 'GET', s.inBase)).tables).toHaveLength(3);
  });
  it('a person who stops it', async () => {
    const before = all(s.db, s.folder);
    atFiles(() => { s.running.parts.moving.stop(s.ada, s.db.prepare('SELECT id FROM moves ORDER BY seq DESC LIMIT 1').get()?.['id'] as Id<'move'>); });
    expect(await ended()).toBe('stopped');
    expect(all(s.db, s.folder)).toEqual(before);
  });
});

describe('a copy of a field that does not come to its end leaves nothing', () => {
  it.each([['of files', 'attachment'], ['of links', 'link'], ['of numbers', 'number']])('an error in one %s', async (_, key) => {
    const before = all(s.db, s.folder);
    s.db.exec("CREATE TRIGGER broken BEFORE UPDATE ON fields WHEN OLD.arriving = 1 AND NEW.arriving = 0 BEGIN SELECT RAISE(ABORT, 'disk is full'); END");
    expect((await field(s.f[key]!)).status).toBe(500);
    expect(all(s.db, s.folder)).toEqual(before);
  });
  it.each([['of files', 'attachment'], ['of links', 'link'], ['of numbers', 'number']])('a crash in one %s', async (_, key) => {
    const before = all(s.db, s.folder);
    const crashed = dataFolder();
    let left: unknown;
    // The last piece finds nothing more, so by then everything is written.
    const { piece } = Pace.prototype;
    vi.spyOn(Pace.prototype, 'piece').mockImplementation(async function (this: Pace, work) {
      const done = await piece.call(this, work);
      if (left === undefined && (done === 0 || (Array.isArray(done) && done.length === 0))) { left = s.db.prepare('SELECT count(*) AS n FROM fields WHERE arriving = 1').get(); cpSync(s.folder, crashed, AS_IT_IS); throw new Error('Something broke'); }
      return done;
    } as typeof piece);
    expect((await field(s.f[key]!)).status).toBe(500);
    expect(left).toEqual({ n: 1 });
    vi.restoreAllMocks();
    expect(all(s.db, s.folder)).toEqual(before);
    expect(await lookAgain(crashed)).toEqual(before);
  });
});

describe('a server that is told to stop', () => {
  it('ends both, and the results of a copy that is there are worked out at the next start', async () => {
    const folder = dataFolder();
    const made = await c.table(s.things, { name: 'Unsettled' });
    s.db.prepare('UPDATE tables SET unsettled = 1 WHERE id = ?').run(made);
    s.db.prepare("UPDATE records SET computed = '{}' WHERE table_id = ?").run(made);
    cpSync(s.folder, folder, AS_IT_IS);
    const again = await startIn(folder, { clock: () => s.clock.ms });
    await again.parts.moving.settled();
    const { db } = again.parts.store;
    const [total] = db.prepare('SELECT computed FROM records WHERE table_id = ? ORDER BY number').all(made);
    expect(Object.keys(JSON.parse(String(total?.['computed']))).length).toBeGreaterThan(4);
    expect(db.prepare('SELECT count(*) AS n FROM tables WHERE unsettled = 1').get()).toEqual({ n: 0 });
    await again.stop();
  });
  it('takes no new ones', async () => {
    const before = all(s.db, s.folder);
    at('links', () => { void s.running.parts.moving.close(); });
    expect(await ended()).toBe('stopped');
    await refused(field(s.f['number']!), 'busy', /about to stop/);
    await refused(s.send('ada', 'POST', `${s.inBase}/tables/${s.things}/duplicate`, {}), 'busy');
    expect(all(s.db, s.folder)).toEqual(before);
  });
});
