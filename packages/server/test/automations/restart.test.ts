import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newId } from '@sharetable/shared';
import type { Id, Step } from '@sharetable/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { stepsOf } from '../../src/data/automations/results.ts';
import { RecordStore } from '../../src/data/records/store.ts';
import { openDatabase } from '../../src/db/open.ts';
import { p, recalculate, t, tables, users } from '../records/fixture.ts';
import { call, create, from, item, runWorld, runnerFor, say, settled, step, text, update } from './running.ts';
import type { RunWorld } from './running.ts';

const folder = mkdtempSync(join(tmpdir(), 'runs-'));
afterAll(() => { rmSync(folder, { recursive: true, force: true }); });

/** A server that starts with a copy of the database, as after a crash at this moment. */
function serverWith(file: string, scripts?: Parameters<typeof runnerFor>[2], now = '2026-12-25T11:00:00Z') {
  const db = openDatabase(file);
  // Nobody pulls the plug on the copy, so it needn't wait for the disk.
  db.exec('PRAGMA journal_mode = MEMORY; PRAGMA synchronous = OFF');
  const errors: unknown[] = [];
  const store = new RecordStore({ db, clock: () => Date.parse(now), recalculate, maxRecordsInMemory: 1_000_000, onListenerError: (error) => errors.push(error) });
  const runner = runnerFor(store, errors, scripts);
  const rows = (sql: string) => db.prepare(sql).all();
  return { db, errors, runner, rows, recover: async () => { runner.recover(); await settled(db); } };
}
let copies = 0;
const copyOf = (w: Pick<RunWorld, 'db'>): string => { const file = join(folder, `${copies += 1}.db`); w.db.exec(`VACUUM INTO '${file}'`); return file; };
/** Runs everything and copies the database before every transaction and after every COMMIT. */
async function copiesOf(w: RunWorld): Promise<string[]> {
  const files: string[] = [];
  const { db } = w;
  const exec = db.exec.bind(db);
  db.exec = (sql: string) => {
    if (sql === 'BEGIN IMMEDIATE') files.push(copyOf({ db: { exec } as RunWorld['db'] }));
    exec(sql);
    if (sql === 'COMMIT') files.push(copyOf({ db: { exec } as RunWorld['db'] }));
  };
  w.runner.wake();
  await w.settled();
  db.exec = exec;
  return files;
}
const loop = newId('step');
/** Finds the projects and gives each a task, and the project the number of the task before. */
function work(): Step[] {
  const all = step({ type: 'findRecords', tableId: tables.projects, limit: 1000, by: { kind: 'conditions', filter: { match: 'all', items: [] } } });
  const task = create(tables.tasks, { [t.title]: text('For ', item(loop, 'cells', p.name), ' ', call('runTime')), [t.project]: item(loop, 'id') });
  const both = step({ type: 'conditional', branches: [{ name: '', description: '', when: { match: 'all', items: [{ left: item(loop, 'cells', p.name), operator: 'isNot', value: 'B' }] }, steps: [task, update(tables.projects, item(loop, 'id'), { [p.budget]: call('length', from(task.id as Id<'step'>, 'cells', t.title)) })] }] });
  return [all, step({ type: 'repeat', items: from(all.id as Id<'step'>, 'records'), steps: [both] }, loop)];
}

describe('after a crash', () => {
  it('goes on after the last finished step, wherever it happened: nothing is lost and nothing done twice', async () => {
    const w = runWorld();
    w.create(tables.projects, { [p.name]: 'A' }, { [p.name]: 'B' }, { [p.name]: 'C' });
    const id = w.steps(work());
    const runs = [w.add(id), w.add(id)];
    const files = await copiesOf(w);
    const outcome = (server: Pick<ReturnType<typeof serverWith>, 'rows' | 'db'>) => ({
      records: server.rows(`SELECT table_id, cells, computed, revision FROM records ORDER BY table_id, number`), links: server.rows('SELECT count(*) AS n FROM links'),
      runs: server.rows('SELECT status, error FROM runs ORDER BY seq'), steps: runs.map((run) => stepsOf(server.db, run).map(({ path, status }) => [path, status])),
    });
    const expected = outcome({ rows: (sql) => w.db.prepare(sql).all(), db: w.db });
    expect(expected.runs).toEqual(Array(2).fill({ status: 'succeeded', error: null }));
    expect(expected.links).toEqual([{ n: 4 }]);
    // Before and after each of 8 writes of records and 2 ends.
    expect(files.length).toBeGreaterThanOrEqual(20);
    for (const file of files) {
      const server = serverWith(file);
      await server.recover();
      // The time in the titles is that of the start, except for a run that had not started: that one starts an hour later.
      const plain = (one: unknown) => JSON.parse(JSON.stringify(one).replaceAll('T11:00:00', 'T10:00:00')) as unknown;
      expect(plain(outcome(server))).toEqual(plain(expected));
      expect(server.errors).toEqual([]);
      server.db.close();
    }
  });
  it('loses none of 200 runs and does none twice', async () => {
    const w = runWorld();
    const tasks = w.create(tables.tasks, ...Array.from({ length: 100 }, (_, nr) => ({ [t.title]: `T${nr}` })));
    const id = w.steps([create(tables.projects, { [p.name]: from('trigger', 'id') }), create(tables.contracts, {})], { parallelRuns: 4 });
    for (let nr = 0; nr < 200; nr += 1) w.add(id, { recordId: tasks[nr % 100]!, trigger: { id: tasks[nr % 100]! } });
    const files: string[] = [];
    let commits = 0;
    w.store.onCommit(() => { if ([50, 151].includes(commits += 1)) files.push(copyOf(w)); });
    w.runner.wake();
    await w.settled();
    expect(files).toHaveLength(2);
    for (const file of files) {
      const server = serverWith(file);
      await server.recover();
      expect(server.rows('SELECT status, count(*) AS n FROM runs GROUP BY status')).toEqual([{ status: 'succeeded', n: 200 }]);
      expect(server.rows(`SELECT count(*) AS n, count(DISTINCT cells) AS names FROM records WHERE table_id = '${tables.projects}'`)).toEqual([{ n: 200, names: 100 }]);
      expect(server.rows(`SELECT count(*) AS n FROM records WHERE table_id = '${tables.contracts}'`)).toEqual([{ n: 200 }]);
      server.db.close();
    }
  });
  it('keeps the start of the run and the full values', async () => {
    const w = runWorld();
    const long = 'x'.repeat(50_000);
    const first = create(tables.projects, { [p.name]: say(long) });
    const id = w.steps([first, create(tables.projects, { [p.name]: text(call('length', from(first.id as Id<'step'>, 'cells', p.name)), ' ', call('runTime')) })]);
    const run = w.add(id);
    const [, , afterFirst = ''] = await copiesOf(w);
    const server = serverWith(afterFirst);
    expect(stepsOf(server.db, run)).toHaveLength(1);
    await server.recover();
    expect(server.rows('SELECT cells FROM records ORDER BY number').map((row) => String(row['cells']).slice(-40))[1]).toContain('50000 2026-12-25T10:00:00.000Z');
    // For the history it is cut, now that nobody needs it any more.
    expect(stepsOf(server.db, run)[0]).toMatchObject({ output: { cut: true, length: expect.any(Number) as number } });
    expect(Number(server.rows('SELECT max(length(output)) AS n FROM run_steps')[0]?.['n'])).toBeLessThan(25_000);
    server.db.close();
  });
  it('stays in the branch it chose, also if the conditions say something else by now', async () => {
    const w = runWorld();
    const branch = (name: string, when: 'today' | null) => ({
      name, description: '', when: when && { match: 'all' as const, items: [{ left: say('2026-12-25'), operator: 'is' as const, value: { mode: when, timeZone: 'UTC' } }] },
      steps: [create(tables.projects, { [p.name]: say(`${name} 1`) }), create(tables.projects, { [p.name]: say(`${name} 2`) })],
    });
    w.add(w.steps([step({ type: 'conditional', branches: [branch('Today', 'today'), branch('Another day', null)] })]));
    const files = await copiesOf(w);
    const names = [];
    for (const file of files) {
      const server = serverWith(file, undefined, '2026-12-26T10:00:00Z');
      const done = server.rows('SELECT 1 FROM records').length;
      await server.recover();
      names.push([done, server.rows('SELECT cells FROM records ORDER BY number').map((row) => (JSON.parse(String(row['cells'])) as Record<string, string>)[p.name])]);
      server.db.close();
    }
    expect(names).toContainEqual([1, ['Today 1', 'Today 2']]);
    expect(names.filter(([done]) => done === 1).every(([, made]) => JSON.stringify(made) === '["Today 1","Today 2"]')).toBe(true);
  });
  it('does not repeat a script that had started', async () => {
    const w = runWorld({ scripts: { run: ({ begin }) => { begin(); return new Promise(() => undefined); } } });
    const run = w.add(w.steps([step({ type: 'runScript', code: '', inputs: {}, secretNames: [], outputs: [] })]));
    w.runner.wake();
    while (w.result(run).steps.length === 0) await new Promise((resolve) => { setImmediate(resolve); });
    let starts = 0;
    const server = serverWith(copyOf(w), { scripts: { run: () => { starts += 1; return Promise.reject(new Error()); } } });
    await server.recover();
    expect(starts).toBe(0);
    expect(server.rows('SELECT status, error FROM runs')).toEqual([{ status: 'interrupted', error: expect.stringMatching(/run it again/) }]);
    expect(stepsOf(server.db, run)).toMatchObject([{ status: 'interrupted' }]);
    server.db.close();
  });
});

describe('stopping the server', () => {
  it('waits for the step, leaves the rest, and the next start goes on', async () => {
    const w = runWorld();
    const ids = w.create(tables.projects, ...Array.from({ length: 100 }, () => ({})));
    const run = w.add(w.steps([step({ type: 'repeat', items: say(ids), steps: [update(tables.projects, item(loop), { [p.name]: say('Done') })] }, loop)]));
    const later = w.add(w.steps([create(tables.contracts, {})], { parallelRuns: 1 }), { cause: { userId: users.ben, via: 'app' } });
    let commits = 0;
    let stopped: Promise<void> | undefined;
    w.store.onCommit(() => { commits += 1; if (commits === 10) stopped = w.runner.stop(); });
    w.runner.wake();
    while (!stopped) await new Promise((resolve) => { setImmediate(resolve); });
    await stopped;
    const done = commits;
    w.runner.wake();
    for (let turn = 0; turn < 20; turn += 1) await new Promise((resolve) => { setImmediate(resolve); });
    expect(commits).toBe(done);
    expect(done).toBeLessThan(100);
    expect(w.result(run).status).toBe('running');
    const server = serverWith(copyOf(w));
    await server.recover();
    expect(server.rows('SELECT status FROM runs ORDER BY seq')).toEqual([{ status: 'succeeded' }, { status: 'succeeded' }]);
    expect(stepsOf(server.db, run)).toHaveLength(101);
    // One revision for making it and one for the update, so nobody was updated twice.
    expect(server.rows(`SELECT DISTINCT revision FROM records WHERE table_id = '${tables.projects}'`)).toEqual([{ revision: 2 }]);
    expect(stepsOf(server.db, later)).toHaveLength(1);
    server.db.close();
  });
});
