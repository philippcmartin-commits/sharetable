import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { constants, getPriority, tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Places } from '../../src/outgoing/places.ts';
import { pause, script, scriptWorld, standIn, until } from './world.ts';

const isAlive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
const PID = 'output("pid", process.pid);';

describe('runners', () => {
  it('start with the first script, are used once, and one waits for the next', async () => {
    const w = scriptWorld();
    expect(w.started()).toBe(0);
    const first = Number(((await w.script(PID)).output as { pid: number }).pid);
    expect(w.started()).toBe(2);
    const second = Number(((await w.script(PID)).output as { pid: number }).pid);
    expect(second).not.toBe(first);
    expect(w.started()).toBe(3);
    await until(() => !isAlive(first) && !isAlive(second));
  });
  it('are given up when nobody needs them for a while', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'runners-'));
    const pids = join(folder, 'pids');
    const one = standIn();
    const w = scriptWorld({ idleMs: 1500, command: () => ({ ...one, env: { ...one.env, PIDS: pids } }) });
    await w.script('');
    const seen = () => readFileSync(pids, 'utf8').trim().split('\n').map(Number);
    // On a busy computer the second one can be given up before it has written its number.
    await until(() => seen().length === 2, 1500).catch(() => undefined);
    await until(() => !seen().some(isAlive), 5000);
    await w.script('');
    // The one that waited is gone: the second script and its successor are both new.
    expect(w.started()).toBe(4);
    await w.scripts.stop();
    rmSync(folder, { recursive: true });
  });
  it('are replaced when the waiting one has died', async () => {
    let next = 0;
    const w = scriptWorld({ command: () => standIn((next += 1) === 2 ? 'dies' : 'fine') });
    await w.script('');
    await pause(300);
    expect((await w.script('log("fine")')).console).toBe('fine');
  });
  it('give their place back when a script can\'t even begin', async () => {
    const w = scriptWorld();
    w.settings.parallel = 1;
    w.settings.isBroken = true;
    expect((await w.script('')).status).toBe('failed');
    w.settings.isBroken = false;
    expect((await w.script('')).status).toBe('succeeded');
  });
  it('are not started any more after the server has stopped', async () => {
    const w = scriptWorld();
    await w.scripts.stop();
    w.add(w.steps([script('')]));
    w.runner.wake();
    await pause(100);
    expect(w.started()).toBe(0);
  });
  it('have a lower priority than the server', async () => {
    const w = scriptWorld({ priority: undefined });
    const run = await w.script('const { getPriority } = await import("node:os"); output("priority", getPriority());');
    expect((run.output as { priority: number }).priority).toBe(constants.priority.PRIORITY_BELOW_NORMAL);
    expect(getPriority()).toBeLessThan(constants.priority.PRIORITY_BELOW_NORMAL);
  });
  it('get nothing of the environment but what the command says', async () => {
    process.env['SHARETABLE_TEST_ONLY'] = 'secret';
    const run = await scriptWorld().script('output("names", Object.keys(process.env));').finally(() => { delete process.env['SHARETABLE_TEST_ONLY']; });
    expect((run.output as { names: string[] }).names).not.toContain('SHARETABLE_TEST_ONLY');
  });
  it('are all gone after the server has stopped, also the one that waits', async () => {
    const w = scriptWorld();
    const { output } = await w.script(PID);
    const id = w.add(w.steps([script('await log(String(process.pid)); for (;;);')]));
    w.runner.wake();
    await until(() => Boolean(w.result(id).steps[0]?.console));
    await w.runner.stop();
    await w.scripts.stop();
    expect(isAlive(Number((output as { pid: number }).pid))).toBe(false);
    expect(isAlive(Number(w.result(id).steps[0]?.console))).toBe(false);
    // Nothing is closed in the history: the next start marks it as interrupted.
    expect(w.result(id)).toMatchObject({ status: 'running', steps: [{ status: 'running' }] });
  });
  it('run no more scripts at once than automations may, and the others wait without being marked as begun', async () => {
    const w = scriptWorld();
    w.settings.parallel = 2;
    const ids = [1, 2, 3].map(() => w.add(w.steps([script('await log("on"); await sleep(600);')])));
    w.runner.wake();
    // Looked at all the time: on a busy computer the first can be done before the second has started.
    let most = 0;
    await until(() => {
      const all = ids.map((id) => w.result(id));
      most = Math.max(most, all.filter(({ status, steps }) => steps.length > 0 && status === 'running').length);
      return all.every(({ status }) => status === 'succeeded');
    });
    expect(most).toBe(2);
  });
});

describe('places', () => {
  const never = new AbortController().signal;
  it('go to those who came first, and whoever gives up leaves the line', async () => {
    const places = new Places(() => 1);
    const order: string[] = [];
    const first = await places.take(never);
    const stop = new AbortController();
    const given = places.take(stop.signal);
    const second = places.take(never).then((release) => { order.push('second'); return release; });
    const third = places.take(never).then((release) => { order.push('third'); return release; });
    stop.abort(new Error('gave up'));
    await expect(given).rejects.toThrow('gave up');
    first();
    first();
    const release = await second;
    await pause(5);
    expect(order).toEqual(['second']);
    release();
    await third;
    await expect(places.take(stop.signal)).rejects.toThrow('gave up');
  });
});
