import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { newId } from '@sharetable/shared';
import type { Step } from '@sharetable/shared';
import { afterAll, describe, expect, it } from 'vitest';
import { stepsOf } from '../../src/data/automations/results.ts';
import { RecordStore } from '../../src/data/records/store.ts';
import { openDatabase } from '../../src/db/open.ts';
import { p, recalculate, tables } from '../records/fixture.ts';
import { create, runWorld, runnerFor, say, settled, step } from './running.ts';

const folder = mkdtempSync(join(tmpdir(), 'runs-'));
afterAll(() => { rmSync(folder, { recursive: true, force: true }); });

type Scripts = NonNullable<NonNullable<Parameters<typeof runWorld>[0]>['scripts']>;
/** Runs the steps, takes a copy at the first COMMIT or BEGIN where `isMoment` holds, and goes on with it in a second server. */
async function crash(steps: Step[], scripts: Scripts, isMoment: (statuses: string[]) => boolean) {
  const w = runWorld({ scripts });
  const run = w.add(w.steps(steps));
  const file = join(folder, `${newId('run')}.db`);
  const exec = w.db.exec.bind(w.db);
  let isTaken = false;
  w.db.exec = (sql: string) => {
    if (!isTaken && sql === 'BEGIN IMMEDIATE' && isMoment(stepsOf(w.db, run).map(({ status }) => status))) { isTaken = true; exec(`VACUUM INTO '${file}'`); }
    exec(sql);
  };
  w.runner.wake();
  await w.settled();
  w.db.exec = exec;
  expect(isTaken).toBe(true);
  const result = (db: typeof w.db) => ({ run: db.prepare('SELECT status, error FROM runs WHERE id = ?').get(run), steps: stepsOf(db, run).map(({ path, status, error }) => [path, status, error]) });
  const whole = result(w.db);
  const db = openDatabase(file);
  const errors: unknown[] = [];
  const store = new RecordStore({ db, clock: () => Date.parse('2026-12-25T11:00:00Z'), recalculate, maxRecordsInMemory: 1_000_000, onListenerError: (error) => errors.push(error) });
  expect(db.prepare('SELECT status FROM runs WHERE id = ?').get(run)).toEqual({ status: 'running' });
  runnerFor(store, errors, { scripts }).recover();
  await settled(db);
  const after = result(db);
  db.close();
  return { whole, after, errors };
}

const script = () => step({ type: 'runScript', code: '', inputs: {}, secretNames: [], outputs: [] });
describe('a crash after a step has failed and before the run is closed', () => {
  it('ends the run as it would have ended, and never starts the script again', async () => {
    let starts = 0;
    const scripts: Scripts = { run: async ({ begin }) => { begin(); starts += 1; return { outputs: {}, console: '', error: 'It broke.' }; } };
    const inside = step({ type: 'repeat', items: say(['a', 'b']), steps: [script(), create(tables.projects, { [p.name]: say('Never') })] });
    const { whole, after, errors } = await crash([inside, script()], scripts, (statuses) => statuses.includes('failed'));
    expect(starts).toBe(1);
    expect(whole.run).toMatchObject({ status: 'failed', error: expect.stringContaining('It broke.') });
    expect([after, errors]).toEqual([whole, []]);
  });
  it('takes the result of a script as it is, also if it looks like a value that was cut for the history', async () => {
    let starts = 0;
    const scripts: Scripts = { run: async ({ begin }) => { begin(); starts += 1; return { outputs: { cut: true, length: 3, start: 'abc' }, console: '', error: null }; } };
    const { whole, after } = await crash([script(), create(tables.projects, { [p.name]: say('Once') })], scripts, (statuses) => statuses[0] === 'succeeded');
    expect([starts, after]).toEqual([1, whole]);
  });
});
