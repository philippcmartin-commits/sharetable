import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import type { ScriptRunner } from '../../src/automation/running/scripts.ts';
import { savedTogether } from '../../src/db/together.ts';
import { p, tables } from '../records/fixture.ts';
import { create, nextTurn, runWorld, say, step } from './running.ts';

const script = () => step({ type: 'runScript', code: '', inputs: {}, secretNames: [], outputs: [] });
/** Scripts that end when the test says so. They stand for steps that take long. */
function slowScripts() {
  const open: { of: (Id<'automation'> | Id<'run'>)[]; end(): void }[] = [];
  const scripts: ScriptRunner = {
    run: ({ actor, signal, begin }) => new Promise((resolve, reject) => {
      begin();
      signal.addEventListener('abort', () => { reject(new Error('stopped')); });
      open.push({ of: [actor.automationId, actor.runId], end: () => { resolve({ outputs: {}, console: 'done', error: null }); } });
    }),
  };
  return { scripts, /** Lets the script of this run end, or the oldest one of this automation. */ finish: (id: Id<'automation'> | Id<'run'>) => { open.splice(open.findIndex(({ of }) => of.includes(id)), 1)[0]?.end(); } };
}
const some = async (turns = 30): Promise<void> => { for (let turn = 0; turn < turns; turn += 1) await nextTurn(); };

describe('the order of runs', () => {
  it('runs one automation in the order of the queue, one after the other', async () => {
    const { scripts, finish } = slowScripts();
    const w = runWorld({ scripts });
    const id = w.steps([script()]);
    for (let count = 0; count < 3; count += 1) w.add(id);
    const states = () => w.runs().map((run) => run['status']);
    w.runner.wake();
    await some();
    expect(states()).toEqual(['running', 'queued', 'queued']);
    finish(id);
    await some();
    expect(states()).toEqual(['succeeded', 'running', 'queued']);
    for (let count = 0; count < 2; count += 1) { finish(id); await some(); }
    expect(states()).toEqual(['succeeded', 'succeeded', 'succeeded']);
  });
  it('runs only so many different automations at once, the longest waiting first', async () => {
    const { scripts, finish } = slowScripts();
    const w = runWorld({ scripts, limits: { parallelAutomations: 2 } });
    const [a = 'wfl', b = 'wfl', c = 'wfl'] = [1, 2, 3].map(() => w.steps([script()]));
    for (const id of [a, a, a, c, b]) w.add(id);
    const running = () => w.runs().filter((run) => run['status'] === 'running').map((run) => run['automation_id']);
    w.runner.wake();
    await some();
    expect(running()).toEqual([a, c]);
    finish(c);
    await some();
    expect(running()).toEqual([a, b]);
  });
  it('never overlaps two runs for the same record, also where several at once are allowed', async () => {
    const { scripts, finish } = slowScripts();
    const w = runWorld({ scripts });
    const id = w.steps([script()], { parallelRuns: 3 });
    const [one = 'rec', two = 'rec'] = w.create(tables.projects, { [p.name]: '1' }, { [p.name]: '2' });
    const [first = 'run'] = [one, one, two, one].map((recordId) => w.add(id, { recordId }));
    const states = () => w.runs().map((run) => String(run['status']).slice(0, 1)).join('');
    w.runner.wake();
    await some();
    expect(states()).toBe('rqrq');
    finish(first);
    await some();
    expect(states()).toBe('srrq');
  });
});

describe('a run that a request sets off', () => {
  it('saves nothing of the request with its own changes', async () => {
    const w = runWorld();
    const id = w.steps([create(tables.projects, {}), create(tables.projects, {})]);
    w.add(id);
    const saved: string[] = [];
    // The request ends at once, while its run goes on.
    savedTogether({ save: () => { saved.push('save'); }, committed: () => { saved.push('committed'); } }, () => { w.runner.wake(); });
    await w.settled();
    w.add(id);
    w.runner.wake();
    await w.settled();
    expect(w.runs().map((run) => run['status'])).toEqual(['succeeded', 'succeeded']);
    expect(saved).toEqual([]);
  });
});

describe('stopping', () => {
  it('takes a waiting run out of the queue and ends a running one', async () => {
    const { scripts } = slowScripts();
    const w = runWorld({ scripts });
    const id = w.steps([script(), create(tables.projects, { [p.name]: say('Never') })]);
    const [first, second] = [w.add(id), w.add(id)];
    w.runner.wake();
    await some();
    expect([w.runner.stopRun(second), w.runner.stopRun(first)]).toEqual([true, true]);
    await w.settled();
    expect([w.result(first), w.result(second)]).toMatchObject([
      { status: 'interrupted', error: expect.stringContaining('Somebody has stopped') as string, steps: [{ status: 'interrupted' }] }, { status: 'interrupted', steps: [] },
    ]);
    expect([w.runner.stopRun(first), w.runner.stopRun(newId('run'))]).toEqual([false, false]);
    expect(w.errors).toEqual([]);
  });
  it('starts nothing for an automation or a base in the trash', async () => {
    const w = runWorld();
    const id = w.steps([create(tables.projects, {})]);
    w.db.prepare("UPDATE automations SET deleted_at = 'now' WHERE id = ?").run(id);
    const first = w.add(id);
    w.runner.wake();
    await w.settled();
    expect(w.result(first)).toMatchObject({ status: 'failed', error: 'The automation was deleted before this run could start.', steps: [] });
    w.db.exec("UPDATE bases SET deleted_at = 'now'");
    for (const base of w.db.prepare('SELECT id FROM bases').all()) w.store.memory.schemaChanged(base['id'] as Id<'base'>);
    expect(await w.go([create(tables.projects, {})])).toMatchObject({ status: 'failed', error: 'Create a record: The base of this automation is in the trash.' });
  });
  it('lets others have a turn between steps', async () => {
    const w = runWorld();
    const loop = newId('step');
    const steps = [step({ type: 'repeat', items: say(Array.from({ length: 80 }, (_, index) => String(index))), steps: [create(tables.projects, {})] }, loop)];
    for (let automation = 0; automation < 4; automation += 1) w.add(w.steps(steps));
    w.runner.wake();
    let turns = 0;
    let isOver = false;
    void w.settled().then(() => { isOver = true; });
    while (!isOver) { await nextTurn(); turns += 1; }
    // Far more than one break for each run. How long they are is measured in `measure.ts`.
    expect(turns).toBeGreaterThan(8);
    expect(w.runs().map((run) => run['status'])).toEqual(Array(4).fill('succeeded'));
  });
});
