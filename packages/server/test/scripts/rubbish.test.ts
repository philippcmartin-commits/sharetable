import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { LineTooLong, linesOf } from '../../src/automation/scripts/lines.ts';
import { p, tables } from '../records/fixture.ts';
import { web } from './web.ts';
import { scriptWorld } from './world.ts';

/** What the server uses more of memory while this goes on, in MB. */
async function memoryDuring(work: () => Promise<unknown>): Promise<number> {
  const before = process.memoryUsage().rss;
  let most = before;
  const timer = setInterval(() => { most = Math.max(most, process.memoryUsage().rss); }, 5);
  try { await work(); } finally { clearInterval(timer); }
  return (most - before) / 1e6;
}

const ASK = '{ url: "https://slow.example/", method: "GET", headers: [], bodyBase64: null, redirect: "follow" }';
/** Requests that never end, because the name is never found. */
const hanging = { network: { resolve: () => new Promise<never>(() => undefined) } };

describe('a runner that does not keep to the protocol', () => {
  it.each([
    ['no JSON', 'await raw("{rubbish\\n")'], ['nothing', 'await raw("\\n")'], ['no object', 'await raw("null\\n")'], ['bytes that are no text', 'await raw(new Uint8Array([255, 254, 0, 10]))'],
    ['an unknown message', 'await say({ type: "NODE_HANDLE", cmd: "NODE_HANDLE" })'], ['ready twice', 'await say({ type: "ready" })'], ['an unknown call', 'await say({ type: "call", call: 1, name: "constructor", ask: {} })'],
    ['a call without a number', 'await say({ type: "call", name: "fetch", ask: {} })'], ['the same number twice', `void call("fetch", ${ASK}, 7); void call("fetch", ${ASK}, 7)`],
    ['a level that is none', 'await log("x", "__proto__")'],
  ])('is ended when it sends %s', async (_, code) => {
    const w = scriptWorld(hanging);
    const run = await w.script(`${code}; for (;;) await sleep(10);`);
    expect(run).toMatchObject({ status: 'failed', error: expect.stringMatching(/^The program that runs the script sent something the server doesn't understand/) });
    expect(w.errors.map(String)).toEqual([expect.stringContaining('understand')]);
  });
  it('is ended when a line never ends, and the memory stays small', async () => {
    const w = scriptWorld();
    await w.script('');
    let error: string | null = null;
    const used = await memoryDuring(async () => { ({ error } = await w.script('const part = "x".repeat(1_000_000); for (;;) await raw(part);')); });
    expect(error).toMatch(/because it sent more than 12 MB at once/);
    expect(used).toBeLessThan(150);
  });
  it('is ended when it asks for too many things at once', async () => {
    const w = scriptWorld(hanging);
    const asking = (many: number) => w.script(`for (let nr = 0; nr < ${many}; nr += 1) void call("fetch", ${ASK}); await sleep(400); process.exit(9)`);
    expect((await asking(51)).error).toMatch(/because it asked for more than 50 things at the same time/);
    expect((await asking(50)).error).toMatch(/has ended unexpectedly/);
  });
  it('gets only five answers of the internet at once, the others wait', async () => {
    let [now, most] = [0, 0];
    const server = await web((_, response) => { now += 1; most = Math.max(most, now); setTimeout(() => { now -= 1; response.end('ok'); }, 50); });
    const w = scriptWorld();
    w.allowed.push({ host: '127.0.0.1', port: server.port });
    const run = await w.script(`await Promise.all(Array.from({ length: 12 }, () => call("fetch", { ...${ASK}, url: "${server.url}" })));`);
    expect(run.error).toBeNull();
    expect([server.seen.length, most]).toEqual([12, 5]);
  });
  it('is ended when what waits is too much', async () => {
    const w = scriptWorld(hanging);
    const run = await w.script(`for (let nr = 0; nr < 6; nr += 1) void call("fetch", { ...${ASK}, method: "POST", bodyBase64: "A".repeat(6_000_000) }); await sleep(9000);`);
    expect(run.error).toMatch(/because it sent too much at the same time/);
  });
  it('is ended when it floods the console', async () => {
    const w = scriptWorld();
    await w.script('');
    const run = await w.script('const many = (JSON.stringify({ type: "log", level: "log", text: "flood" }) + "\\n").repeat(1000); for (;;) await raw(many);');
    expect(run.error).toMatch(/wrote far too much to the console/);
    expect(run.console).toHaveLength(200_000 + '\n[The rest is left out: the console keeps 200,000 characters.]'.length);
  });
});

describe('calls with a wrong inside', () => {
  it('is told in a moment and with little memory when there are millions of entries', async () => {
    const w = scriptWorld();
    await w.script('');
    let run: Awaited<ReturnType<typeof w.script>> | null = null;
    const used = await memoryDuring(async () => {
      run = await w.script(`const fields = Object.fromEntries(Array.from({ length: 700_000 }, (_, nr) => [nr, 1]));
        for (const records of [Array(2_000_000).fill(null), [fields]]) await call("createRecords", { tableId: "${tables.projects}", records }).catch((error) => log(error.code));`);
    });
    expect(run).toMatchObject({ error: null, console: 'tooLarge\ntooLarge' });
    expect(used).toBeLessThan(600);
  });
  const answer = (ask: string) => `try { await ${ask}; log("done"); } catch (error) { log(error.code + ": " + error.message); }`;
  it.each([
    ['call("selectRecords", null)', 'invalidRequest: This is not what “selectRecords” needs.'],
    ['call("createRecords", { tableId: "tblX", records: [] })', 'invalidRequest: This is not what “createRecords” needs, look at tableId.'],
    [`call("createRecords", { tableId: "${tables.projects}", records: [{ __proto__x: 1 }] })`, 'invalidRequest: This is not what “createRecords” needs, look at records › 0 › __proto__x.'],
    [`call("selectRecords", { tableId: "${tables.projects}", fieldIds: [], recordIds: Array(101).fill("recAAAAAAAAAAAAAA") })`, 'tooLarge: At most 100 record IDs at once, but there are 101.'],
    [`call("deleteRecords", { tableId: "${tables.projects}", recordIds: Array(51).fill("recAAAAAAAAAAAAAA") })`, 'tooLarge: At most 50 records at once, but there are 51. Split the list and write one part after the other.'],
    [`call("updateRecords", { tableId: "${tables.projects}", records: [{ id: "recAAAAAAAAAAAAAA", fields: { "${p.name}": "secret value" } }] })`, 'notFound: Record 1 of the list: This record does not exist.'],
    ['call("fetch", { url: 5 })', 'invalidRequest: This is not what “fetch” needs, look at url.'],
  ])('%s is an error for the script, not its end', async (ask, said) => {
    const w = scriptWorld();
    expect(await w.script(answer(ask))).toMatchObject({ status: 'succeeded', console: said });
    expect(w.errors).toEqual([]);
  });
  it('a fault of the server is told in general words, with the details in the log', async () => {
    const w = scriptWorld();
    w.create(tables.projects, {});
    Object.defineProperty(w.store.memory, 'ready', { value: () => Promise.reject(new Error('C:\\inside\\of\\the\\server')) });
    const run = await w.script(answer(`call("selectRecords", { tableId: "${tables.projects}", fieldIds: [] })`));
    expect(run.console).toBe('serverError: Something went wrong in the program itself. The details are in the log of the server.');
    expect(String(w.errors[0])).toContain('inside');
  });
});

describe('lines', () => {
  const read = async (most: number, ...chunks: string[]): Promise<string[]> => {
    const lines: string[] = [];
    for await (const line of linesOf(Readable.from(chunks.map((chunk) => Buffer.from(chunk))), most)) lines.push(line);
    return lines;
  };
  it('come whole, however they are cut', async () => {
    const all = 'one\n\nzwölf ist 12 ✓\nlast\n';
    const bytes = Buffer.from(all);
    for (const size of [1, 2, 3, 7, 100]) {
      const lines: string[] = [];
      for await (const line of linesOf(Readable.from(Array.from({ length: Math.ceil(bytes.length / size) }, (_, nr) => bytes.subarray(nr * size, (nr + 1) * size))), 50)) lines.push(line);
      expect(lines).toEqual(['one', '', 'zwölf ist 12 ✓', 'last']);
    }
  });
  it('may be as long as allowed and not one byte longer, with or without an end', async () => {
    expect(await read(4, '1234\n12', '34\n')).toEqual(['1234', '1234']);
    await expect(read(4, '12345\n')).rejects.toThrow(LineTooLong);
    await expect(read(4, '123', '45')).rejects.toThrow(LineTooLong);
  });
});
