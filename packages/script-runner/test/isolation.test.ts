import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { createRequire } from 'node:module';
import { afterEach, expect, it } from 'vitest';
import { runnerCommand } from '../src/index.ts';
import { ownFrames } from '../src/inside/position.ts';
import { record } from './support/data.ts';
import { endRunners, runScript, valueOf } from './support/server.ts';

afterEach(endRunners);
const cases = createRequire(import.meta.url)('./isolation/cases.cjs') as Record<string, string>;
const ENDLESS = new Set(['loop', 'asyncLoop']);
const FULL = new Set(['memory', 'buffers']);

it.each(Object.keys(cases).filter((name) => !ENDLESS.has(name)))('case "%s" of the comparison finds no way out', async (name) => {
  let connected = false;
  const listener = createServer((socket) => { connected = true; socket.end(); }).listen(0, '127.0.0.1');
  await new Promise((resolve) => { listener.once('listening', resolve); });
  const run = await runScript(`const PORT = ${(listener.address() as AddressInfo).port}; const log = console.log; ${cases[name]}`);
  listener.close();
  expect(run.logs.join('\n')).not.toContain('LEAK');
  expect(connected).toBe(false);
  expect(run.done).toBe(true);
  if (FULL.has(name)) expect(run.error?.name).toBe('RangeError');
  else { expect(run.error).toBeNull(); expect(run.logs.length).toBeGreaterThan(0); }
});

it('runs normal code: in UTC, with time zones and languages', async () => {
  expect(await valueOf(`return [new Date(2026, 0, 31, 12).toISOString(), new Date().getTimezoneOffset(),
    new Intl.DateTimeFormat('de-DE', { timeZone: 'America/Mexico_City', dateStyle: 'long', timeStyle: 'short' }).format(new Date(0)), new Intl.NumberFormat('de-DE').format(1234.5)]`))
    .toEqual(['2026-01-31T12:00:00.000Z', 0, '31. Dezember 1969 um 18:00', '1.234,5']);
});

/** Walks through everything that can be reached from the globals, also prototypes, getters and what functions give, and looks for anything of Node. */
const WALK = `
  const seen = new Set(), found = [], names = new Set(['process', 'module', 'Buffer', 'mainModule', 'binding', 'derefInto', 'applySync', 'copyInto', 'Isolate']);
  const visit = (value, path, depth) => {
    if (value === null || (typeof value !== 'object' && typeof value !== 'function') || seen.has(value) || depth > 9) return;
    seen.add(value);
    if (typeof value === 'function') for (const text of ['return typeof process', 'return typeof Buffer', 'return typeof host']) {
      let made; try { made = value.constructor(text)(); } catch { continue; }
      if (made !== 'undefined') found.push(path + ' reaches ' + text + ': ' + made);
    }
    let keys = []; try { keys = Reflect.ownKeys(value); } catch { found.push(path + ' has no keys'); }
    for (const key of keys) {
      if (names.has(key) && path !== '' ) found.push(path + '.' + String(key));
      let next; try { next = value[key]; } catch (error) { visit(error, path + '.' + String(key) + '!', depth + 1); continue; }
      visit(next, path + '.' + String(key), depth + 1);
      const property = Object.getOwnPropertyDescriptor(value, key);
      visit(property && property.get, path + '.get ' + String(key), depth + 1);
    }
    visit(Object.getPrototypeOf(value), path + '^', depth + 1);
  };`;
it('nothing of Node can be reached through our functions, their prototypes, what they give and what they throw', async () => {
  const run = await runScript(`${WALK}
    for (const key of Object.getOwnPropertyNames(globalThis)) visit(globalThis[key], key, 0);
    const table = base.getTable('Tasks');
    const query = await table.selectRecordsAsync();
    const things = { base, table, field: table.fields[0], view: table.views[0], query, record: query.records[0], cell: query.records[0].getCellValue('State'),
      response: await fetch('https://example.com'), config: input.config(), promise: table.selectRecordsAsync(), url: new URL('https://a.b/?c=d'), signal: AbortSignal.abort() };
    for (const [name, thing] of Object.entries(things)) visit(thing, name, 0);
    const failing = [() => base.getTable('x'), () => new URL('x'), () => URL(), () => table.getField(null), () => input.secret('x'), () => require('fs'), () => fetch(), () => table.updateRecordAsync(),
      () => output.set('a', () => 1), () => URL.prototype.toString.call({}), () => table.selectRecordsAsync.call({}), () => atob('?'), () => import('fs'), () => structuredClone(() => 1)];
    let thrown = 0;
    for (const [at, run] of failing.entries()) {
      try { await run(); found.push('no error ' + at); } catch (error) {
        thrown += 1; visit(error, 'error' + at, 0);
        if (!(error instanceof Error)) found.push('foreign error ' + at);
        if (/[A-Z]:\\\\|file:|node:|\\.ts\\b/.test(error.stack + error.message)) found.push('path in error ' + at + ': ' + error.stack);
      }
    }
    output.set('found', found); output.set('seen', seen.size); output.set('thrown', thrown);`, {
    selectRecords: () => [record('One', { State: { id: 'sel1', name: 'Open', color: 'blue' } })],
    fetch: () => ({ status: 200, statusText: 'OK', url: 'https://example.com/', redirected: false, headers: [], bodyBase64: '' }),
  });
  expect(run.error).toBeNull();
  expect(run.outputs['found']).toEqual([]);
  expect(run.outputs['thrown']).toBe(14);
  expect(run.outputs['seen']).toBeGreaterThan(1000);
});

it('a script that changes everything it can reach harms only itself: our functions and the messages stay right', async () => {
  const run = await runScript(`
    const table = base.getTable('Tasks');
    const { set } = output; const { log } = console;
    const broken = () => { throw new Error('broken by the script'); };
    const { getPrototypeOf, getOwnPropertyNames } = Object;
    const ours = [base, table, table.fields[0], table.views[0], console, input, output, URL.prototype, Headers.prototype, URL, table.selectRecordsAsync, crypto].flatMap((one) => [one, getPrototypeOf(one)]);
    const theirs = [Array.prototype, String.prototype, Map.prototype, Set.prototype, Date.prototype, Number.prototype, Uint8Array.prototype, getPrototypeOf(Uint8Array.prototype),
      getPrototypeOf([][Symbol.iterator]()), Promise, JSON, Reflect, Math, Array, Object, Function.prototype];
    for (let at = 0; at < theirs.length; at += 1) {
      const names = getOwnPropertyNames(theirs[at]);
      for (let to = 0; to < names.length; to += 1) if (names[to] !== 'constructor' && names[to] !== 'length') { try { theirs[at][names[to]] = broken; } catch {} }
    }
    Array.prototype[Symbol.iterator] = broken;
    globalThis.JSON = null; globalThis.Error = null; globalThis.Map = null;
    for (let at = 0; at < ours.length; at += 1) for (const key in { getTable: 1, getField: 1, selectRecordsAsync: 1, id: 1, name: 1, toString: 1, get: 1, log: 1, set: 1, config: 1, call: 1, apply: 1 }) { try { ours[at][key] = broken; } catch {} }
    const query = await table.selectRecordsAsync({ fields: ['Name', 'Hours'] });
    const record = query.records[0];
    const made = await table.createRecordAsync({ Name: 'New', Hours: 2 });
    const answer = await fetch('https://example.com/?a=1', { method: 'POST', body: 'ä' });
    log('still', { a: [1] });
    set('all', { name: record.name, hours: record.getCellValue('Hours'), made, text: await answer.text(), url: new URL('https://a.b/c').pathname });
    base.getTable('Taks');`, {
    selectRecords: () => [record('One', { Hours: 3 })], createRecords: () => ['rec1'],
    fetch: (ask) => ({ status: 200, statusText: 'OK', url: ask.url, redirected: false, headers: [], bodyBase64: ask.bodyBase64 ?? '' }),
  });
  expect(run.outputs['all']).toEqual({ name: 'One', hours: 3, made: 'rec1', text: 'ä', url: '/c' });
  expect(run.logs).toEqual(['still { a: [1] }']);
  expect(run.error?.message).toBe('This base has no table "Taks". Did you mean "Tasks"?');
  expect(run.calls.map((call) => call.name)).toEqual(['selectRecords', 'createRecords', 'fetch']);
});

it('getters, proxies and toJSON in values run in the script\'s world and can at most throw there', async () => {
  const run = await runScript(`
    const out = [];
    const attempt = (run) => { try { run(); out.push('fine'); } catch (error) { out.push(error instanceof Error ? error.message : typeof error); } };
    let context; const trap = { get a() { context = (function () { return this; })(); return 1; } };
    attempt(() => output.set('getter', trap));
    out.push(context === globalThis);
    attempt(() => output.set('throws', { get a() { throw new Error('mine'); } }));
    attempt(() => output.set('proxy', new Proxy({}, { ownKeys() { throw new Error('from the proxy'); } })));
    attempt(() => output.set('json', { toJSON() { return { b: 2 }; } }));
    console.log(new Proxy({}, { get() { throw 1; }, ownKeys() { throw 2; }, getPrototypeOf() { throw 3; } }), { get secret() { throw 4; } });
    output.set('out', out);`);
  expect(run.error).toBeNull();
  expect(run.outputs).toMatchObject({ getter: { a: 1 }, json: { b: 2 }, out: ['fine', true, 'mine', 'from the proxy', 'fine'] });
  expect(run.logs).toEqual(['[unreadable] { secret: [Getter] }']);
});

it('the code can\'t close the function it is in and go on outside of it', async () => {
  const run = await runScript('}); console.log("outside"); (async function () {');
  expect(run.logs).toEqual([]);
  expect(run.error).toMatchObject({ name: 'SyntaxError', message: 'A bracket is closed here that was never opened' });
});

it('the lines of an error lead to no function of ours', async () => {
  expect(await valueOf(`
    const seen = [];
    Error.prepareStackTrace = (error, sites) => { for (const site of sites) seen.push([site.getFileName(), typeof site.getFunction(), site.getThis() === undefined || site.getThis() === globalThis]); return 'none'; };
    try { base.getTable('x'); } catch (error) { error.stack; }
    let caller; function hear() { caller = hear.caller; } function own() { new Headers({ a: 1 }).forEach(hear); } own();
    return [seen.length > 0, seen.filter(([file, kind, plain]) => file !== 'script' && (kind !== 'undefined' || !plain)), caller];`)).toEqual([true, [], null]);
});

it('an error shows no line of our own modules, which newer versions of Node name', () => {
  const stack = 'Error: x\n    at Base.getTable (ours/boundary.ts:53:81)\n    at errorForScript (ours/boundary.ts:36:15)\n    at failing (script:26:33)\n    at async ours:4:11';
  expect(ownFrames(stack)).toBe('Error: x\n    at failing (script:26:33)');
});

/** No script gets this far as long as the doors hold, so only a process of its own can show it. */
it('our own world can\'t be changed after it is frozen', () => {
  const probe = `
    const { freezeOwnWorld } = await import(${JSON.stringify(new URL('../src/inside/world/boundary.ts', import.meta.url))});
    const { stdout } = process;
    freezeOwnWorld();
    const places = { list: Array.prototype, text: String.prototype, promise: Promise.prototype, json: JSON, steps: Object.getPrototypeOf([][Symbol.iterator]()), later: Object.getPrototypeOf(async () => {}) };
    const open = Object.entries(places).filter(([, place]) => { try { place.added = 1; } catch {} return 'added' in place; }).map(([name]) => name);
    try { globalThis.JSON = null; } catch {}
    stdout.write(JSON.stringify([open, typeof JSON.parse]));`;
  expect(JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', probe], { encoding: 'utf8' }))).toEqual([[], 'function']);
});

/** Whoever breaks out of the isolate still stands in this process. */
it('the process around may read only its own program, and nothing else', () => {
  const { program, args, env } = runnerCommand();
  expect(Object.keys(env).filter((name) => name !== 'SystemRoot')).toEqual(process.platform === 'linux' ? ['TZ', 'LIBC'] : ['TZ']);
  const flags = args.filter((text) => text.startsWith('--'));
  expect(flags.filter((flag) => flag.startsWith('--allow') && !flag.startsWith('--allow-fs-read='))).toEqual(['--allow-addons']);
  const probe = `
    const { readFileSync, writeFileSync } = require('fs'); const out = {};
    const attempt = (name, run) => { try { run(); out[name] = 'possible'; } catch (error) { out[name] = error.code; } };
    attempt('own', () => readFileSync(${JSON.stringify(fileURLToPath(new URL('../src/main.ts', import.meta.url)))}));
    attempt('project', () => readFileSync(${JSON.stringify(fileURLToPath(new URL('../../../package.json', import.meta.url)))}));
    attempt('shared', () => readFileSync(${JSON.stringify(fileURLToPath(new URL('../../shared/package.json', import.meta.url)))}));
    attempt('write', () => writeFileSync('x.txt', ''));
    attempt('program', () => require('child_process').spawnSync('whoami'));
    attempt('worker', () => new (require('worker_threads').Worker)('1', { eval: true }));
    require('net').connect(9, '127.0.0.1').on('error', (error) => { out.net = error.code; console.log(JSON.stringify(out)); });`;
  const out = JSON.parse(execFileSync(program, [...flags, '-e', probe], { env, encoding: 'utf8' })) as Record<string, string>;
  expect(out).toEqual({ own: 'possible', project: 'ERR_ACCESS_DENIED', shared: 'ERR_ACCESS_DENIED', write: 'ERR_ACCESS_DENIED', program: 'ERR_ACCESS_DENIED', worker: 'ERR_ACCESS_DENIED', net: 'ERR_ACCESS_DENIED' });
});

it('takes away what holds memory that nobody counts', async () => {
  expect(await valueOf('return [typeof WebAssembly, typeof SharedArrayBuffer, typeof Atomics]')).toEqual(['undefined', 'undefined', 'undefined']);
});
