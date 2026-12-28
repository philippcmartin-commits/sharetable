import { describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { create, from, say } from '../automations/running.ts';
import { p, tables } from '../records/fixture.ts';
import { script, scriptWorld, standIn, until } from './world.ts';

describe('how a script ends', () => {
  it('gives its outputs to the steps after it', async () => {
    const w = scriptWorld();
    const first = script('output("name", start.inputs.greeting + "!"); output("extra", [1]);', { inputs: { greeting: say('Hello') }, outputs: [{ name: 'name', type: 'string' }] });
    const { status, steps } = await w.run([first, create(tables.projects, { [p.name]: from(first.id, 'name') })]);
    expect(status).toBe('succeeded');
    expect(steps[0]).toMatchObject({ status: 'succeeded', input: { greeting: 'Hello' }, output: { name: 'Hello!', extra: [1] }, console: '' });
    expect(w.cell(tables.projects, (steps[1]?.output as { id: Id<'record'> }).id, p.name)).toBe('Hello!');
    expect(w.errors).toEqual([]);
  });
  it('says what its error was and where', async () => {
    const run = await scriptWorld().script('log("before"); throw new TypeError("No such thing");');
    expect(run).toMatchObject({ status: 'failed', error: 'TypeError: No such thing (line 3, column 7)', console: 'before', runStatus: 'failed' });
  });
  it('is stopped when the time is over, also in an endless loop, and counts from the start of the script', async () => {
    const w = scriptWorld({ limits: { seconds: 1 } });
    const begin = performance.now();
    const run = await w.script('await log("here"); for (;;);');
    expect(run).toMatchObject({ status: 'failed', console: 'here', error: expect.stringMatching(/^The script was stopped because it took longer than 1 second\. What the script did before stays\./) });
    expect(performance.now() - begin).toBeGreaterThan(1000);
    expect(performance.now() - begin).toBeLessThan(7000);
    w.limits.seconds = 60;
    expect(await w.script('await sleep(1200); log("done")')).toMatchObject({ status: 'succeeded', console: 'done' });
  });
  it.each([['its own code', 'process.exit(86)', []], ['the end of Node', 'const a = []; for (;;) a.push(new Array(1e5).fill(Math.random()));', ['--max-old-space-size=60']]])('says that the memory was full, by %s', async (_, code, flags) => {
    const w = scriptWorld({ command: () => standIn('fine', ...flags) });
    expect((await w.script(code)).error).toMatch(/needed more than 512 megabytes of memory/);
    expect(w.errors).toEqual([]);
  });
  it('says that its process has ended, keeps what was written, and puts the last words into the log', async () => {
    const w = scriptWorld();
    w.secrets['KEY'] = 'very-secret-1';
    const run = await w.script('await log("so far"); console.error("fault with very-secret-1"); setTimeout(() => process.exit(9), 50); await sleep(5000)', { secretNames: ['KEY'] });
    expect(run).toMatchObject({ status: 'failed', console: 'so far', error: expect.stringMatching(/^The program that runs the script has ended unexpectedly/) });
    expect(String(w.errors[0])).toContain('fault with [secret KEY]');
  });
  it('carries out what the script asked for without waiting', async () => {
    const w = scriptWorld();
    expect((await w.script(`call('createRecords', { tableId: '${tables.projects}', records: [{ '${p.name}': 'Late' }] });`)).status).toBe('succeeded');
    expect(w.db.prepare('SELECT count(*) AS n FROM records').get()).toEqual({ n: 1 });
  });
  it.each([['silent', 'was not ready in time'], ['dies', 'ended before it was ready'], ['talksFirst', 'ended before it was ready']])('does not start with a runner that %s', async (mode, log) => {
    const w = scriptWorld({ command: () => standIn(mode), ...(mode === 'silent' ? { startMs: 700 } : {}) });
    const run = await w.script('log("never")');
    expect(run).toMatchObject({ status: 'failed', console: null, error: expect.stringMatching(/^The program that runs scripts did not start/) });
    expect(String(w.errors[0])).toContain(log);
  });
  it('does not start when there is no such program', async () => {
    const w = scriptWorld({ command: () => ({ program: 'no-such-program-anywhere', args: [], env: {} }) });
    expect((await w.script('')).error).toMatch(/did not start/);
  });
});

describe('declared outputs', () => {
  const outputs = (['string', 'number', 'boolean', 'list', 'object'] as const).map((type) => ({ name: type, type }));
  it('may be left out or null, and fit their type otherwise', async () => {
    const w = scriptWorld();
    expect((await w.script('output("string", null)', { outputs })).status).toBe('succeeded');
    expect((await w.script('output("string", ""); output("number", 0); output("boolean", false); output("list", []); output("object", {});', { outputs })).status).toBe('succeeded');
  });
  it.each([['string', '1', 'a text', 'a number'], ['number', '"1"', 'a number', 'a text'], ['boolean', '0', 'yes or no', 'a number'], ['list', '{}', 'a list', 'an object'], ['object', '[]', 'an object', 'a list']])('fail as %s with another type', async (name, value, wanted, got) => {
    const run = await scriptWorld().script(`output("${name}", ${value})`, { outputs });
    expect(run).toMatchObject({ status: 'failed', error: `The output “${name}” has to be ${wanted}, but the script set ${got}. Change the script or the type of the output.` });
  });
  it('count with their last value', async () => {
    expect((await scriptWorld().script('output("number", "x"); output("number", 5);', { outputs })).output).toEqual({ number: 5 });
  });
});

describe('stopping', () => {
  it('ends a script at once when a person stops the run, and keeps what it wrote', async () => {
    const w = scriptWorld();
    const id = w.add(w.steps([script('log("begun"); for (;;) await sleep(5);'), create(tables.projects, {})]));
    w.runner.wake();
    await until(() => w.result(id).steps[0]?.console === 'begun');
    w.runner.stopRun(id);
    await until(() => w.result(id).status === 'interrupted', 2000);
    expect(w.result(id).steps).toMatchObject([{ status: 'interrupted', console: 'begun', error: expect.stringMatching(/^Somebody has stopped this run/) }]);
    expect(w.get(tables.projects, id as never)).toBeUndefined();
  });
  it('leaves a run that still waits for its runner as it was when the server stops', async () => {
    const w = scriptWorld({ command: () => standIn('silent') });
    const id = w.add(w.steps([script('')]));
    w.runner.wake();
    await until(() => w.started() === 1);
    await w.runner.stop();
    expect(w.result(id)).toMatchObject({ status: 'running', steps: [] });
  });
});
