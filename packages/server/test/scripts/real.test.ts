import { constants } from 'node:os';
import type { Id } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { runnerCommand } from '../../../script-runner/src/index.ts';
import { uploadAttachment } from '../../src/data/attachments/upload.ts';
import { PNG, bytes, fileWorld, sent } from '../attachments/fixture.ts';
import { office } from '../automationApi/office.ts';
import type { Office } from '../automationApi/office.ts';
import { options, p, t, tables, users } from '../records/fixture.ts';
import { web } from './web.ts';
import { pause, script, scriptWorld, until } from './world.ts';

// The runner itself, in its real process, together with the server.
const real = { command: runnerCommand };
const { projects, tasks } = tables;

describe('a real script', () => {
  it('reads, changes and creates records, and gives outputs', async () => {
    const w = scriptWorld(real);
    w.create(projects, { [p.name]: 'House', [p.budget]: 10 }, { [p.name]: 'Garden', [p.budget]: 20 });
    w.secrets['KEY'] = 'very-secret-1';
    const run = await w.script(`
      const { limit } = input.config();
      const table = base.getTable("${projects}");
      const { records } = await table.selectRecordsAsync({ fields: ["${p.budget}"], sorts: [{ field: "${p.budget}", direction: "desc" }] });
      const large = records.filter((record) => record.getCellValue("${p.budget}") > limit);
      for (const record of large) await table.updateRecordAsync(record, { "${p.name}": record.name + "!" });
      output.set("made", await table.createRecordAsync({ "${p.name}": "Pool", "${p.status}": { name: "Done" } }));
      output.set("names", (await table.selectRecordsAsync({ fields: [] })).records.map((record) => record.name));
      console.log("key", input.secret("KEY"));
      console.warn(records.length);
      output.set("zone", base.timeZone ?? null);`, { inputs: { limit: { k: 'value', value: 15 } as never }, secretNames: ['KEY'], outputs: [{ name: 'names', type: 'list' }] });
    expect(run).toMatchObject({ error: null, status: 'succeeded', console: 'key [secret KEY]\n[warning] 2', output: { names: ['House', 'Garden!', 'Pool'], made: expect.stringMatching(/^rec/) } });
    expect(w.cell(projects, (run.output as { made: Id<'record'> }).made, p.status)).toBe(options.done);
    expect(w.errors).toEqual([]);
  });
  it('can write back everything it has read', async () => {
    const files = fileWorld();
    const w = scriptWorld({ ...real, files: files.context.files });
    const [house] = w.create(projects, { [p.name]: 'House', [p.status]: options.open, [p.tags]: [options.open, options.done], [p.budget]: 12.5, [p.owner]: users.ben, [p.team]: [users.ada, users.ben] }) as [Id<'record'>];
    w.create(tasks, { [t.title]: 'Dig', [t.project]: [house] });
    await uploadAttachment({ ...files.context, store: w.store }, () => w.all, { tableId: projects, recordId: house, fieldId: p.files }, sent(), (id) => `/files/${id}`);
    const before = w.get(projects, house)?.cells;
    const ids = [p.name, p.status, p.tags, p.budget, p.owner, p.team, p.tasks, p.files];
    const run = await w.script(`const table = base.getTable("${projects}"); const ids = ${JSON.stringify(ids)};
      const { records: [one] } = await table.selectRecordsAsync({ fields: ids });
      await table.updateRecordAsync(one, Object.fromEntries(ids.map((id) => [id, one.getCellValue(id)])));
      const [{ url }] = one.getCellValue("${p.files}"); output.set("bytes", (await (await fetch(url)).arrayBuffer()).byteLength);`);
    expect(run).toMatchObject({ error: null, output: { bytes: bytes(PNG).length } });
    expect(w.get(projects, house)?.cells).toEqual(before);
  });
  it('gets errors it can catch, and says where it failed', async () => {
    const w = scriptWorld(real);
    const run = await w.script(`const table = base.getTable("${projects}");\ntry { await table.createRecordAsync({ "${p.status}": { name: "Nowhere" } }); } catch (error) { console.log(error.message); }\nawait table.createRecordAsync({ "${p.budget}": "12" });`);
    expect(run).toMatchObject({ status: 'failed', console: expect.stringContaining('This option does not exist'), error: expect.stringMatching(/Expected a number.*\(line 3, column \d+\)$/) });
  });
  it('that forgets to wait is still carried out', async () => {
    const w = scriptWorld(real);
    const run = await w.script(`const main = async () => { const table = base.getTable("${projects}"); const id = await table.createRecordAsync({}); await table.updateRecordAsync(id, { "${p.name}": "Late" }); }; main();`);
    expect(run.error).toBeNull();
    expect(w.db.prepare('SELECT cells FROM records').all().map((row) => JSON.parse(String(row['cells'])))).toEqual([{ [p.name]: 'Late' }]);
  });
  it('reads thousands of records at once', async () => {
    const w = scriptWorld(real);
    for (let part = 0; part < 60; part += 1) w.create(projects, ...Array.from({ length: 50 }, (_, nr) => ({ [p.name]: `P${part * 50 + nr}` })));
    const run = await w.script(`const { records } = await base.getTable("${projects}").selectRecordsAsync({ fields: ["${p.name}"] }); output.set("last", [records.length, records.at(-1).name]);`);
    expect(run).toMatchObject({ error: null, output: { last: [3000, 'P2999'] } });
  });
});

describe('a script that means harm', () => {
  it('ends when it needs too much memory, and says so', async () => {
    const w = scriptWorld({ ...real, limits: { memoryMb: 128 } });
    for (const code of ['const all = []; for (;;) all.push(new Array(100_000).fill(Math.random()));', 'const all = []; for (;;) all.push(new Uint8Array(10_000_000).fill(1));', 'let text = "x"; for (;;) text += text + Math.random();']) {
      const run = await w.script(code);
      expect(run.status).toBe('failed');
      expect(run.error).toMatch(/memory|Invalid string length|allocation failed/i);
    }
    expect(await w.script('console.log("the next one is fine")')).toMatchObject({ status: 'succeeded', console: 'the next one is fine' });
  });
  it('is ended when it catches every error of full memory and goes on', async () => {
    const w = scriptWorld({ ...real, limits: { memoryMb: 128, seconds: 3 } });
    const run = await w.script('let all = []; for (;;) { try { all.push(new Uint8Array(5_000_000).fill(1)); } catch { all = []; } }');
    expect(run).toMatchObject({ status: 'failed', error: expect.stringMatching(/took longer than 3 seconds|megabytes of memory/) });
  });
  it('finds no files, no programs, no environment and no network of its own', async () => {
    const run = await scriptWorld(real).script(`const names = ["process", "module", "Buffer", "Deno"];
      output.set("found", names.filter((name) => { try { return typeof globalThis[name] !== "undefined"; } catch { return false; } }));
      const tries = [() => require("fs"), () => new WebSocket("ws://127.0.0.1"), () => new XMLHttpRequest(), () => import("node:fs"), () => (async () => 0).constructor("return process.env")(), () => (0, eval)("require('fs').readFileSync('C:/Windows/win.ini')")];
      for (const attempt of tries) try { console.log("LEAK", await attempt()); } catch (error) { console.log(error.name); }`);
    expect(run.error).toBeNull();
    expect(run.output).toEqual({ found: [] });
    expect(run.console).not.toContain('LEAK');
    expect(run.console?.split('\n')).toHaveLength(6);
  });
  it('reaches no other program of this computer, but one that an admin has allowed', async () => {
    const [closed, open] = [await web((_, response) => { response.end('closed'); }), await web((_, response) => { response.end('open'); })];
    const w = scriptWorld(real);
    w.allowed.push({ host: '127.0.0.1', port: open.port });
    const run = await w.script(`for (const url of ["http://127.0.0.1:${closed.port}/", "http://localhost:${closed.port}/", "http://[::1]:${closed.port}/", "http://0x7f.1:${closed.port}/", "http://2130706433:${closed.port}/", "http://192.168.0.1/", "http://localhost:4300/api/v1/session", "file:///C:/Windows/win.ini"])
      try { await fetch(url); console.log("LEAK " + url); } catch (error) { console.log("refused"); }
      output.set("text", await (await fetch("${open.url}")).text());`);
    expect(run).toMatchObject({ error: null, output: { text: 'open' }, console: Array(8).fill('refused').join('\n') });
    expect(closed.connections()).toBe(0);
  });
});

describe('the server', () => {
  /** The longest time somebody waited for an answer while this went on. */
  async function longestWait(o: Office, isOver: () => Promise<boolean>): Promise<number> {
    let longest = 0;
    for (const end = performance.now() + 20_000; ; await pause(20)) {
      const begin = performance.now();
      await o.column(o.tasks, o.name);
      longest = Math.max(longest, performance.now() - begin);
      if (await isOver()) return longest;
      if (performance.now() > end) throw new Error('It never ends');
    }
  }
  it('goes on for everybody else while scripts loop without an end or fill their memory, and ends them in time', async () => {
    const o = await office({ scripts: { priority: constants.priority.PRIORITY_NORMAL } });
    await o.must('ada', 'PATCH', '/settings', { scriptSeconds: 3, scriptMemoryMb: 128 });
    for (const code of ['for (;;);', 'const all = []; for (;;) all.push(new Array(100_000).fill(Math.random()));', `await base.getTable("${o.log}").createRecordAsync({ "${o.entry}": "written" });`]) await o.automation({ type: 'recordCreated', tableId: o.tasks }, [script(code)]);
    await o.add(o.tasks, { [o.name]: 'One' });
    const isOver = async () => { const runs = await o.runs(); return runs.length === 3 && runs.every(({ status }) => status !== 'queued' && status !== 'running'); };
    expect(await longestWait(o, isOver)).toBeLessThan(2000);
    const errors = await Promise.all((await o.runs()).map(async ({ id }) => (await o.run(id)).steps[0]?.error ?? null));
    expect(errors).toContain(null);
    expect(errors).toContainEqual(expect.stringContaining('took longer than 3 seconds'));
    expect(errors).toContainEqual(expect.stringMatching(/memory/i));
    expect(await o.column(o.log, o.entry)).toEqual(['written']);
  });
  it('gives a script the secrets and the allowed addresses of its base, and says which secret is missing', async () => {
    const o = await office({ scripts: { priority: constants.priority.PRIORITY_NORMAL } });
    const { port, url, seen } = await web((_, response) => { response.end('hello'); });
    await o.must('ada', 'POST', `${o.inBase}/secrets`, { name: 'API_KEY', value: 'invented-Value-7391' });
    await o.must('ada', 'PUT', `${o.inBase}/allowed-addresses`, { addresses: [{ host: '127.0.0.1', port }] });
    const code = `const key = input.secret("API_KEY"); const answer = await fetch("${url}/", { headers: { Authorization: "Bearer " + key } }); console.log(key, await answer.text());`;
    await o.automation({ type: 'recordCreated', tableId: o.tasks }, [script(code, { secretNames: ['API_KEY'] })]);
    const finished = async (count: number) => { for (;;) { const runs = await o.runs(); if (runs.length === count && runs.every(({ status }) => status !== 'queued' && status !== 'running')) return o.run(runs[0]!.id); await pause(20); } };
    await o.add(o.tasks, { [o.name]: 'One' });
    expect(await finished(1)).toMatchObject({ status: 'succeeded', steps: [{ console: '[secret API_KEY] hello' }] });
    expect(seen).toMatchObject([{ headers: { authorization: 'Bearer invented-Value-7391' } }]);
    const [{ id }] = (await o.must('ada', 'GET', `${o.inBase}/secrets`)).secrets;
    await o.must('ada', 'DELETE', `${o.inBase}/secrets/${id}`);
    o.clock.ms += 1000;
    await o.add(o.tasks, { [o.name]: 'Two' });
    const failed = await finished(2);
    expect(failed).toMatchObject({ status: 'failed', steps: [{ error: expect.stringContaining('no secret “API_KEY”') }] });
    expect(seen).toHaveLength(1);
  });
  it('ends a real runner at once when a person stops the run', async () => {
    const w = scriptWorld(real);
    const id = w.add(w.steps([script('console.log("on"); await new Promise((resolve) => setTimeout(resolve, 60_000));')]));
    w.runner.wake();
    await until(() => w.result(id).steps[0]?.console === 'on');
    w.runner.stopRun(id);
    await until(() => w.result(id).status === 'interrupted', 2000);
  });
});
