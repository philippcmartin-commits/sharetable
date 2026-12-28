import { afterEach, expect, it } from 'vitest';
import { endRunners, runScript, valueOf } from './support/server.ts';

/* A script that gets hold of an object of the runner's own world must not get any further with it. */

afterEach(endRunners);
const answer = { status: 200, statusText: 'OK', url: 'https://example.com/', redirected: false, headers: [], bodyBase64: 'e30=' } as never;
/** `spy(name)`: a function that notes the list it is called with. `far`: whether something leads to a global object that is not the script's. */
const SPY = `
  const seen = {};
  const spy = (name, result) => new Proxy(function () {}, { apply(target, self, given) { seen[name] ??= given; return result; } });
  const far = (thing) => { try { return thing.constructor.constructor('return this')() !== globalThis; } catch { return false; } };
  const farFunction = (run) => { try { return run.constructor('return this')() !== globalThis; } catch { return false; } };`;

it('a Proxy as a function sees a list of its own world', async () => {
  const run = await runScript(`${SPY}
    setTimeout(spy('timer'), 1, 'given');
    new Headers({ a: '1' }).forEach(spy('headers'));
    new URLSearchParams('a=1').forEach(spy('params'));
    output.set('data', { toJSON: spy('toJSON', 'text') });
    const controller = new AbortController();
    controller.signal.onabort = spy('onabort');
    controller.signal.addEventListener('abort', spy('listener'));
    controller.abort();
    await new Promise((resolve) => setTimeout(resolve, 20));
    output.set('seen', Object.entries(seen).map(([name, given]) => [name, given.length, given instanceof Array, far(given)]));`);
  expect(run.error).toBeNull();
  expect(run.outputs['data']).toBe('text');
  expect(run.outputs['seen']).toEqual([['headers', 3, true, false], ['params', 3, true, false], ['toJSON', 1, true, false], ['onabort', 1, true, false], ['listener', 1, true, false], ['timer', 1, true, false]]);
});

it('no list or function of ours leads to our global object, wherever it comes out', async () => {
  const run = await runScript(`${SPY}
    String(new URL('https://a.b/' + String({ toString: spy('ignored', '') })));
    btoa({ [Symbol.toPrimitive]: spy('text', 'x') });
    const table = base.getTable('Tasks');
    // Our promises ask every object they end with for "then".
    let ways = [];
    Object.defineProperty(Object.prototype, 'then', { configurable: true, get() { return undefined; }, set() {} });
    delete Object.prototype.then;
    Object.prototype.then = function (...given) { ways.push(...given); delete Object.prototype.then; given[0]('mine'); };
    const got = await table.selectRecordsAsync();
    output.set('result', { ways: ways.length > 0, text: seen.text !== undefined, maker: seen.text.constructor.constructor.name, far: [far(seen.text), ...ways.map(farFunction)], got: typeof got });`, { selectRecords: () => [] });
  expect(run.error).toBeNull();
  const { ways, text, maker, far } = run.outputs['result'] as { ways: boolean; text: boolean; maker: string; far: boolean[] };
  // V8 refuses to make a function out of a text for another world. Ours doesn't even lead to `Function`, only to `Object`.
  expect([ways, text, maker]).toEqual([true, true, 'Object']);
  expect(far).toEqual(far.map(() => false));
});

it('a class shows neither itself nor the one it is built on', async () => {
  expect(await valueOf(`return ['Request', 'Response', 'Headers', 'URL', 'URLSearchParams', 'AbortSignal'].map((name) => {
    const Kind = globalThis[name];
    class Mine extends Kind { extra() { return 1; } }
    return [Kind.name, Object.getPrototypeOf(Kind) === Function.prototype, Kind.prototype.constructor === Kind, Object.getPrototypeOf(Mine) === Kind];
  })`)).toEqual(['Request', 'Response', 'Headers', 'URL', 'URLSearchParams', 'AbortSignal'].map((name) => [name, true, true, true]));
  expect(await valueOf(`class Mine extends Request { extra() { return this.method; } } const one = new Mine('https://a.b/', { method: 'post', body: 'hello' });
    return [one.extra(), await one.text(), one instanceof Mine, one instanceof Request, AbortSignal.abort().aborted];`)).toEqual(['POST', 'hello', true, true, true]);
  expect((await runScript('URL("https://a.b");')).error?.message).toBe('URL needs "new"');
});

it('fetch takes no signal that was not made here, and asks a real one without the functions of the script', async () => {
  const forged = await runScript(`const forged = Object.create(AbortSignal.prototype);
    Object.defineProperty(forged, 'addEventListener', { value() { console.log('LEAK'); } });
    await fetch('https://example.com', { signal: forged });`, { fetch: () => answer });
  expect(forged.error?.message).toMatch(/AbortController/);
  const real = await runScript(`const { signal } = new AbortController();
    for (const name of ['addEventListener', 'removeEventListener', 'throwIfAborted']) Object.defineProperty(signal, name, { value() { console.log('LEAK'); } });
    const params = new URLSearchParams('a=1');
    Object.defineProperty(params, 'toString', { value: () => 'b=2' });
    output.set('status', (await fetch('https://example.com', { signal, method: 'POST', body: params })).status);`, { fetch: () => answer });
  expect([real.error, real.outputs['status'], real.logs]).toEqual([null, 200, []]);
  expect(real.calls[0]?.ask).toMatchObject({ bodyBase64: btoa('a=1') });
});

it('an ID that the script put over that of a field goes nowhere', async () => {
  const run = await runScript(`const table = base.getTable('Tasks');
    const field = table.getField('Name');
    Object.defineProperty(field, 'id', { value: 123 });
    await table.selectRecordsAsync({ fields: ['Name'], sorts: [{ field: 'Name' }] });`, { selectRecords: () => [] });
  expect(run.error).toBeNull();
  const { fieldIds, sorts } = run.calls[0]?.ask as { fieldIds: string[]; sorts: { fieldId: string }[] };
  expect(fieldIds).toEqual([expect.stringMatching(/^fld/)]);
  expect(sorts[0]?.fieldId).toBe(fieldIds[0]);
});

it('an enormous stack of an error that nobody waits for ends the script quickly', async () => {
  const run = await runScript(`const error = new Error('mine'); error.stack = 'Error: mine\\n    at script:' + '1'.repeat(20_000_000) + 'x'; Promise.reject(error); await new Promise((resolve) => setTimeout(resolve, 1000));`);
  expect(run.error).toMatchObject({ message: 'mine', line: null });
});
