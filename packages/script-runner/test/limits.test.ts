import { afterEach, describe, expect, it } from 'vitest';
import { SCRIPT_EXIT_MEMORY, SCRIPT_MOST } from '../../shared/src/index.ts';
import { startWith } from './support/data.ts';
import { endRunners, runScript, startRunner, valueOf } from './support/server.ts';

afterEach(endRunners);

describe('a script that never lets go', () => {
  const LOOPS = {
    loop: 'for (;;) {}', 'loop with await': 'for (;;) await null', 'endless promises': 'const next = () => { Promise.resolve().then(next); }; next(); await new Promise(() => {})',
    'loop that writes': 'for (;;) console.log("x")', 'loop that asks': 'for (;;) new URL("https://a.b")', 'endless pattern': '/(a+)+$/.test("a".repeat(50) + "b")',
    'waits for nothing': 'await new Promise(() => {})', 'timers': 'setInterval(() => {}, 0); await new Promise(() => {})',
  };
  it.each(Object.entries(LOOPS))('%s: ends at once when the server is gone', async (_, code) => {
    const runner = startRunner();
    await runner.ready;
    runner.send({ type: 'start', start: startWith(`console.log("runs"); ${code}`) });
    await new Promise<void>((resolve) => { runner.onMessage((message) => { if (message.type === 'log') resolve(); }); });
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    expect(runner.child.exitCode).toBeNull();
    const from = performance.now();
    runner.child.stdin?.end();
    const { code: exit } = await runner.ended;
    expect(exit).toBe(0);
    expect(performance.now() - from).toBeLessThan(2500);
  });
  it('a waiting runner ends too', async () => {
    const runner = startRunner();
    await runner.ready;
    runner.child.stdin?.end();
    expect((await runner.ended).code).toBe(0);
  });
});

describe('memory', () => {
  const FULL = {
    lists: 'const all = []; for (;;) all.push(new Array(1e5).fill(Math.random()))',
    objects: 'const all = new Map(); for (let at = 0; ; at += 1) all.set(at, { at })',
    texts: 'const all = []; for (;;) all.push("é€".repeat(1e6) + all.length)',
    'buffers that are caught': 'const all = []; for (;;) { try { all.push(new Uint8Array(1e6).fill(1)); } catch { all.push(new Array(1e5).fill(1.5)); } }',
    timers: 'for (;;) setTimeout(() => {}, 1e6)',
    'calls that nobody waits for': 'const table = base.getTable("Tasks"); for (;;) table.selectRecordsAsync()',
  };
  it.each(Object.entries(FULL))('full of %s: says so and ends with its own exit code', async (_, code) => {
    const run = await runScript(code, { selectRecords: () => new Promise(() => { /* never */ }) }, {}, 20);
    expect(run.error?.message).toBe('The script needed more than 64 MB of memory and was ended');
    expect(run.code).toBe(SCRIPT_EXIT_MEMORY);
  });
  it('a buffer of gigabytes is an error that the script can catch', async () => {
    expect(await valueOf('try { return new ArrayBuffer(8e9).byteLength } catch (error) { return [error instanceof RangeError, new Array(4e9 - 1e9).length] }')).toEqual([true, 3e9]);
  });
  it('the limit from the start counts, also when the runner was started with another', async () => {
    const code = 'const all = []; for (let at = 0; at < 100; at += 1) all.push(new Uint8Array(1e6).fill(1)); console.log("fits")';
    const start = startWith(code);
    for (const [waiting, wanted, logs] of [[64, 256, 1], [256, 64, 0]] as const) {
      const runner = startRunner(waiting);
      await runner.ready;
      let seen = 0;
      runner.onMessage((message) => { if (message.type === 'log') seen += 1; });
      runner.send({ type: 'start', start: { ...start, limits: { ...start.limits, memoryMb: wanted } } });
      await runner.ended;
      expect(seen).toBe(logs);
    }
  });
});

it('writes no more to the console than allowed, and says that something is missing', async () => {
  const run = await runScript('for (let at = 0; at < 500; at += 1) console.log("x".repeat(500)); console.log({ list: new Array(1e6).fill("y".repeat(50)) }); console.error("last")');
  const characters = run.logs.reduce((sum, text) => sum + text.length, 0);
  expect(run.done).toBe(true);
  expect(characters).toBeGreaterThan(SCRIPT_MOST.console * 0.9);
  expect(characters).toBeLessThan(SCRIPT_MOST.console + 600);
  expect(run.levels.at(-1)).toBe('warn');
  expect(run.logs.at(-1)).toContain('The console is full');
});

it('shortens a single huge value', async () => {
  const run = await runScript('console.log("a".repeat(1e6)); console.log(new Array(1e6).fill(1)); let deep = {}; for (let at = 0; at < 1e4; at += 1) deep = { deep }; console.log(deep);');
  expect(run.logs.map((text) => text.length <= 20_002)).toEqual([true, true, true]);
  expect(run.logs[1]).toContain('… 999900 more');
  expect(run.logs[2]).toContain('[Object]');
});

it('all outputs together have a limit, and a new value replaces the old one', async () => {
  const run = await runScript(`
    const half = "x".repeat(${SCRIPT_MOST.output * 0.6});
    output.set("a", half); output.set("a", half + "y");
    try { output.set("b", half); } catch (error) { console.log(error.message); }
    output.set("a", 1); output.set("b", half);`);
  expect(run.error).toBeNull();
  expect(run.logs).toHaveLength(1);
  expect(run.logs[0]).toContain('all outputs of a script together can have 1000000 characters');
  expect(Object.keys(run.outputs)).toEqual(['a', 'b']);
});

describe('many calls at once', () => {
  it('sends no more than allowed before an answer comes, keeps the order and loses none', async () => {
    let [open, most] = [0, 0];
    const full = Promise.withResolvers<void>();
    const run = await runScript(`
      const table = base.getTable('Tasks');
      const ids = await Promise.all(Array.from({ length: 400 }, (_, at) => table.createRecordAsync({ Hours: at })));
      output.set('ids', ids);`, {
      createRecords: async ({ records }) => {
        open += 1; most = Math.max(most, open);
        // All wait until as many as allowed are there, and a little longer: one too many would come then.
        if (open === SCRIPT_MOST.waitingCalls) setTimeout(full.resolve, 100);
        await full.promise;
        open -= 1;
        return records.map((record) => `rec${Object.values(record)[0]}`);
      },
    });
    expect(most).toBe(SCRIPT_MOST.waitingCalls);
    expect(run.calls.map((call) => call.name === 'createRecords' && Object.values(call.ask.records[0] ?? {})[0])).toEqual(Array.from({ length: 400 }, (_, at) => at));
    expect(run.outputs['ids']).toEqual(Array.from({ length: 400 }, (_, at) => `rec${at}`));
  });
  it('a request that is longer than the server takes is an error of the script, and the next one works', async () => {
    const run = await runScript(`
      const table = base.getTable('Tasks');
      try { await table.updateRecordAsync('rec1', { Notes: 'é'.repeat(6.5e6) }); } catch (error) { console.log(error.name, error.message); }
      try { await fetch('https://a.b', { method: 'POST', body: new Uint8Array(${SCRIPT_MOST.requestBytes + 1}) }); } catch (error) { console.log(error.message); }
      await table.updateRecordAsync('rec1', { Notes: 'short' });`, {}, { limits: { ...startWith('').limits, memoryMb: 256 } });
    expect(run.error).toBeNull();
    expect(run.logs).toEqual(['RangeError This is too much for one request. Send it in smaller parts.', 'A request can send at most 5 MB, this body has 5.0 MB']);
    expect(run.calls).toHaveLength(1);
  });
});
