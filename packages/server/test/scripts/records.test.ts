import { DEFAULT_RUN_SETTINGS, newId } from '@sharetable/shared';
import type { FilterGroup, Id, ViewConfig } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { carryOutCall } from '../../src/automation/scripts/calls.ts';
import { deleteRecords } from '../../src/data/records/write.ts';
import { baseId, eventsAfter, gate, lastSeq, options, p, t, tables, users, where } from '../records/fixture.ts';
import { pause, script, scriptWorld, standIn, until } from './world.ts';
import type { ScriptWorld } from './world.ts';

const { projects, tasks } = tables;
const grid = (more: Partial<ViewConfig>): string => JSON.stringify({ type: 'grid', filter: null, sort: [], group: [], fields: [], color: null, mayReveal: false, rowHeight: 'short', ...more });
function view(w: ScriptWorld, name: string, more: Partial<ViewConfig>, owner: string | null = null): Id<'view'> {
  const id = newId('view');
  w.db.prepare("INSERT INTO views (id, table_id, name, type, config, owner_id, position, created_at) VALUES (?, ?, ?, 'grid', ?, ?, 1, ?)").run(id, projects, name, grid(more), owner, 't');
  return id;
}
/** What the script gets, as the names of the records. */
async function names(w: ScriptWorld, ask: object): Promise<unknown> {
  const run = await w.script(`try { output("names", (await select(${JSON.stringify({ tableId: projects, fieldIds: [], ...ask })})).map(({ name }) => name)); } catch (error) { output("names", error.message); }`);
  expect(run.error).toBeNull();
  return (run.output as { names: unknown }).names;
}

describe('reading records', () => {
  it('gives the asked fields as the API does, with their texts where they differ', async () => {
    const w = scriptWorld();
    const [a = 'rec'] = w.create(projects, { [p.name]: 'House', [p.status]: options.open, [p.budget]: 12.5, [p.owner]: users.ben, [p.team]: [] });
    w.create(tasks, { [t.title]: 'Dig', [t.project]: [a] });
    const run = await w.script(`output("records", await select({ tableId: "${projects}", fieldIds: ${JSON.stringify([p.name, p.status, p.budget, p.owner, p.team, p.tasks, p.nr])} }));`);
    const link = expect.objectContaining({ name: 'Dig' });
    expect((run.output as { records: unknown }).records).toEqual([{
      id: a, name: 'House', cells: { [p.name]: 'House', [p.status]: { id: options.open, name: 'Open', color: 'blue' }, [p.budget]: 12.5, [p.owner]: { id: users.ben, name: 'Ben' }, [p.tasks]: [link], [p.nr]: 1 },
      strings: { [p.status]: 'Open', [p.budget]: '12.50', [p.owner]: 'Ben', [p.tasks]: 'Dig', [p.nr]: '1' },
    }]);
  });
  it('keeps the order of the table, of a sort, of a view, or of the IDs that were asked for', async () => {
    const w = scriptWorld();
    const [b, a, c] = w.create(projects, { [p.name]: 'B', [p.budget]: 1 }, { [p.name]: 'A', [p.budget]: 2 }, { [p.name]: 'C', [p.budget]: 2 }) as [Id<'record'>, Id<'record'>, Id<'record'>];
    const some = view(w, 'Two', { filter: where(p.name, 'isNot', 'B'), sort: [{ fieldId: p.name, direction: 'desc' }] });
    expect(await names(w, {})).toEqual(['B', 'A', 'C']);
    expect(await names(w, { sorts: [{ fieldId: p.budget, direction: 'desc' }, { fieldId: p.name, direction: 'desc' }] })).toEqual(['C', 'A', 'B']);
    expect(await names(w, { viewId: some })).toEqual(['C', 'A']);
    expect(await names(w, { viewId: some, sorts: [{ fieldId: p.name, direction: 'asc' }] })).toEqual(['A', 'C']);
    expect(await names(w, { recordIds: [c, newId('record'), b, a, c] })).toEqual(['C', 'B', 'A']);
    expect(await names(w, { recordIds: [c, b, a], viewId: some })).toEqual(['C', 'A']);
    expect(await names(w, { recordIds: [c, b, a], sorts: [{ fieldId: p.budget, direction: 'desc' }] })).toEqual(['A', 'C', 'B']);
    expect(await names(w, { recordIds: [] })).toEqual([]);
  });
  it('refuses what is not there or not for automations', async () => {
    const w = scriptWorld();
    const other = newId('table');
    w.db.prepare("INSERT INTO workspaces (id, name, position, created_at) VALUES ('wspAAAAAAAAAAAAAA', 'W', 1, 't')").run();
    w.db.prepare("INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES ('appAAAAAAAAAAAAAA', 'wspAAAAAAAAAAAAAA', 'Other', 'UTC', 1, 't')").run();
    w.db.prepare("INSERT INTO tables (id, base_id, name, position, created_at) VALUES (?, 'appAAAAAAAAAAAAAA', 'Other', 1, 't')").run(other);
    const asksForUser = { match: 'all', items: [{ fieldId: p.owner, operator: 'is', value: { actor: 'currentUser' } }] } as unknown as FilterGroup;
    expect(await names(w, { tableId: other })).toBe('This table does not exist.');
    expect(await names(w, { tableId: newId('table') })).toBe('This table does not exist.');
    expect(await names(w, { fieldIds: [t.title] })).toMatch(/This field does not exist/);
    expect(await names(w, { viewId: view(w, 'Mine', {}, users.ada) })).toBe('This view does not exist.');
    expect(await names(w, { viewId: view(w, 'Me', { filter: asksForUser }) })).toMatch(/^This view asks who/);
    const write = await w.script(`try { await call("createRecords", { tableId: "${other}", records: [{}] }); } catch (error) { log(error.message); }`);
    expect(write.console).toBe('This table does not exist.');
  });
  it('sends many in parts, each record once, also when others work meanwhile', async () => {
    const w = scriptWorld();
    const all: Id<'record'>[] = [];
    for (let part = 0; part < 20; part += 1) all.push(...w.create(projects, ...Array.from({ length: 50 }, (_, nr) => ({ [p.name]: `P${part * 50 + nr}` }))));
    // The script takes its time with the first part, and somebody deletes, adds and renames.
    const running = w.script(`const found = select({ tableId: "${projects}", fieldIds: ["${p.name}"] }); await log("asked"); const end = Date.now() + 400; while (Date.now() < end); const all = await found;
      output("ids", new Set(all.map(({ id }) => id)).size); output("count", all.length); output("inOrder", all.slice(0, 990).every(({ name }, nr) => name === "P" + nr)); output("parts", parts.get(1));`);
    await pause(300);
    deleteRecords(w.store, w.all, { tableId: projects, ids: all.slice(-10) });
    w.create(projects, { [p.name]: 'New' });
    const run = await running;
    expect(run.error).toBeNull();
    const { ids, count, inOrder, parts } = run.output as { ids: number; count: number; inOrder: boolean; parts: number[] };
    expect(ids).toBe(count);
    expect(inOrder).toBe(true);
    expect(Math.max(...parts)).toBeLessThanOrEqual(200);
    expect(parts.length).toBeGreaterThanOrEqual(5);
  });
  it('waits for a runner that does not read, without piling up the records', async () => {
    const w = scriptWorld();
    for (let part = 0; part < 20; part += 1) w.create(projects, ...Array.from({ length: 50 }, () => ({ [p.name]: 'x'.repeat(20_000) })));
    let stringified = 0;
    const own = JSON.stringify;
    const id = w.add(w.steps([script(`process.stdin.pause(); void call("selectRecords", { tableId: "${projects}", fieldIds: ["${p.name}"] }); await log("asked"); await sleep(700); process.exit(9);`)]));
    JSON.stringify = ((value: unknown, ...rest: []) => { if (typeof value === 'object' && value !== null && 'strings' in value) stringified += 1; return own(value, ...rest); }) as typeof JSON.stringify;
    try {
      w.runner.wake();
      await until(() => w.result(id).status === 'failed');
    } finally { JSON.stringify = own; }
    expect(stringified).toBeGreaterThan(0);
    // 20 MB in all. What fits into the pipe and one or two parts are written, nothing more.
    expect(stringified).toBeLessThan(100);
  });
});

describe('the base a script gets', () => {
  it('has its tables, fields, shared views and people, without personal views and forms', async () => {
    const w = scriptWorld();
    const shared = view(w, 'Everyone', {});
    view(w, 'Mine', {}, users.ada);
    const form = view(w, 'Form', {});
    w.db.prepare("UPDATE views SET type = 'form', config = ? WHERE id = ?").run(JSON.stringify({ type: 'form', title: '', intro: '', thanks: '', fields: [] }), form);
    w.db.prepare("UPDATE users SET status = 'suspended' WHERE id = ?").run(users.ben);
    const run = await w.script(`const { base } = start; const table = base.tables.find(({ id }) => id === "${projects}");
      output("base", [base.id, base.timeZone, base.tables.length, table.primaryFieldId, table.fields.some(({ id }) => id === "${p.budget}")]); output("views", table.views); output("people", base.people.map(({ id }) => id));`);
    expect(run.error).toBeNull();
    const { base, views, people } = run.output as { base: unknown[]; views: unknown[]; people: string[] };
    expect(base).toEqual([baseId, 'UTC', Object.keys(tables).length, p.name, true]);
    expect(views).toEqual([{ id: shared, name: 'Everyone', type: 'grid', url: `http://localhost:4300/${baseId}/${projects}/${shared}` }]);
    expect(people).toContain(users.ada);
    expect(people).not.toContain(users.ben);
  });
});

describe('writing records', () => {
  const caught = (code: string) => `try { ${code}; log("fine"); } catch (error) { log(error.code + ": " + error.message); }`;
  const write = (name: string, ask: object) => caught(`await call("${name}", ${JSON.stringify(ask)})`);
  it('goes through the same door as every other write: events, history and the chain of automations', async () => {
    const w = scriptWorld();
    w.automation('Listener', { trigger: { type: 'recordCreated', tableId: projects }, steps: [] });
    const before = lastSeq(w.db);
    const run = await w.script(`const [a, b] = await call("createRecords", { tableId: "${projects}", records: [{ "${p.name}": "A" }, {}] });
      await call("updateRecords", { tableId: "${projects}", records: [{ id: a, fields: { "${p.name}": "A2" } }] }); await call("deleteRecords", { tableId: "${projects}", recordIds: [b] });
      output("names", (await select({ tableId: "${projects}", fieldIds: [] })).map(({ name }) => name));`);
    expect(run).toMatchObject({ status: 'succeeded', output: { names: ['A2'] } });
    const events = eventsAfter(w.db, before);
    expect(events.map(({ kind }) => kind)).toEqual(['recordCreated', 'recordCreated', 'recordUpdated', 'recordDeleted']);
    const [{ id, automation_id: automationId } = {}] = w.runs();
    for (const { cause } of events) expect(cause).toMatchObject({ via: 'automation', automation: { automationId, runId: id, depth: expect.any(Number) } });
    expect(DEFAULT_RUN_SETTINGS.maxChainLength).toBeGreaterThan(0);
  });
  it('changes all records or none, and says which one is wrong', async () => {
    const w = scriptWorld();
    const run = await w.script(write('createRecords', { tableId: projects, records: [{ [p.name]: 'Fine' }, { [p.budget]: 'secret text' }] }));
    expect(run.console).toBe('invalidValue: Record 2 of the list: Field “budget”: Expected a number.');
    expect(w.db.prepare('SELECT count(*) AS n FROM records').get()).toEqual({ n: 0 });
  });
  it('takes at most as many at once as the setting says', async () => {
    const w = scriptWorld({ limits: { recordsPerBatch: 2 } });
    expect((await w.script(write('createRecords', { tableId: projects, records: [{}, {}] }))).console).toBe('fine');
    expect((await w.script(write('createRecords', { tableId: projects, records: [{}, {}, {}] }))).console).toMatch(/^tooLarge: At most 2 records at once, but there are 3/);
  });
  it('finds options by name or ID, never makes a new one, and guesses nothing from a text', async () => {
    const w = scriptWorld();
    const one = async (fields: object) => (await w.script(write('createRecords', { tableId: projects, records: [fields] }))).console;
    for (const value of ['Done', options.done, { id: options.done }, { name: 'Done' }]) expect(await one({ [p.status]: value, [p.tags]: [value, 'Open'] })).toBe('fine');
    const cells = w.db.prepare('SELECT cells FROM records').all().map((row) => JSON.parse(String(row['cells'])) as Record<string, unknown>);
    expect(cells).toEqual(Array(4).fill({ [p.status]: options.done, [p.tags]: [options.done, options.open] }));
    expect(await one({ [p.status]: 'Dnoe' })).toBe('invalidValue: Record 1 of the list: Field “status”: This option does not exist.');
    expect(await one({ [p.tags]: ['Open', 'New'] })).toMatch(/This option does not exist/);
    expect(await one({ [p.budget]: '12' })).toMatch(/Expected a number/);
    expect(await one({ [p.tasks]: 'Dig' })).toMatch(/Expected a list/);
    expect(await one({ [p.nr]: 5 })).toMatch(/This field is filled by the server/);
    expect(w.store.memory.schema(baseId)?.fields.get(p.status)?.options).toMatchObject({ options: [{ name: 'Open' }, { name: 'Done' }] });
  });
  it('takes a Date for a day and for a time, both in UTC', async () => {
    const w = scriptWorld();
    const [day, time] = [newId('field'), newId('field')];
    const field = w.db.prepare("INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, 90, 't')");
    field.run(day, projects, 'Day', 'date', '{"format":"iso"}');
    field.run(time, projects, 'Time', 'dateTime', '{"format":"iso","hour12":false,"timeZone":"Asia/Tokyo"}');
    const run = await w.script(`await call("createRecords", { tableId: "${projects}", records: [new Date(Date.UTC(2026, 11, 24, 23, 30)), "2026-12-24"].map((day) => ({ "${day}": day, "${time}": new Date(Date.UTC(2026, 11, 24, 23, 30)) })) });`);
    expect(run.error).toBeNull();
    expect(w.db.prepare('SELECT cells FROM records').all().map((row) => JSON.parse(String(row['cells'])))).toEqual(Array(2).fill({ [day]: '2026-12-24', [time]: '2026-12-24T23:30:00.000Z' }));
    expect((await w.script(write('createRecords', { tableId: projects, records: [{ [day]: '24/12/2026' }] }))).console).toMatch(/Expected a date like/);
  });
  it('happens in the order of the calls, so a script reads what it has written', async () => {
    const run = await scriptWorld().script(`for (let nr = 0; nr < 5; nr += 1) void call("createRecords", { tableId: "${projects}", records: [{ "${p.name}": "N" + nr }] });
      output("names", (await select({ tableId: "${projects}", fieldIds: [] })).map(({ name }) => name));`);
    expect(run.output).toEqual({ names: ['N0', 'N1', 'N2', 'N3', 'N4'] });
  });
  it('waits for a reading that began before, so nothing in it is newer', async () => {
    const w = scriptWorld();
    const all: Id<'record'>[] = [];
    for (let part = 0; part < 20; part += 1) all.push(...w.create(projects, ...Array.from({ length: 50 }, () => ({ [p.name]: 'x'.repeat(5000) }))));
    const run = await w.script(`const found = select({ tableId: "${projects}", fieldIds: ["${p.name}"] }); const write = call("updateRecords", { tableId: "${projects}", records: [{ id: "${all.at(-1)}", fields: { "${p.name}": "new" } }] }, 77);
      await log("asked"); const end = Date.now() + 200; while (Date.now() < end); await write; output("first", records.get(1).at(-1).name.slice(0, 3)); void found;`);
    expect(run).toMatchObject({ error: null, output: { first: 'xxx' } });
    expect(w.cell(projects, all.at(-1)!, p.name)).toBe('new');
  });
  it('is not carried out when it was still waiting for its turn at the end', async () => {
    const w = scriptWorld({ limits: { seconds: 1 } });
    for (let part = 0; part < 20; part += 1) w.create(projects, ...Array.from({ length: 50 }, () => ({ [p.name]: 'x'.repeat(5000) })));
    // The reading never ends, because nobody takes it.
    await w.script(`process.stdin.pause(); void call("selectRecords", { tableId: "${projects}", fieldIds: ["${p.name}"] }); for (let nr = 2; nr < 9; nr += 1) void call("createRecords", { tableId: "${projects}", records: [{}] }, nr); await sleep(9000);`);
    await pause(300);
    expect(w.db.prepare('SELECT count(*) AS n FROM records').get()).toEqual({ n: 1000 });
    expect(w.errors).toEqual([]);
  });
  it('stays when the runner dies right after, and nothing that waited comes later', async () => {
    const w = scriptWorld({ command: () => standIn() });
    const create = (name: string) => `raw(${JSON.stringify(`${JSON.stringify({ type: 'call', call: 100 + name.length, name: 'createRecords', ask: { tableId: projects, records: [{ [p.name]: name }] } })}\n`)})`;
    const run = await w.script(`await call("createRecords", { tableId: "${projects}", records: [{ "${p.name}": "Kept" }] }); process.exit(9);`);
    expect(run.error).toMatch(/ended unexpectedly\. What the script did before stays/);
    expect(w.db.prepare('SELECT count(*) AS n FROM records').get()).toEqual({ n: 1 });
    // One that came whole before the end is carried out or not, but never half, and never after the step is closed.
    await w.script(`await ${create('Last')}; process.exit(9);`);
    const count = w.db.prepare('SELECT count(*) AS n FROM records').get();
    await pause(100);
    expect(w.db.prepare('SELECT count(*) AS n FROM records').get()).toEqual(count);
  });
  it('is not carried out when the script ended while its table was still being read', async () => {
    const w = scriptWorld();
    const stop = new AbortController();
    const actor = { kind: 'automation' as const, automationId: newId('automation'), baseId, runId: newId('run'), startedBy: null, depth: 1 };
    const { ready } = w.store.memory;
    w.store.memory.ready = async (tableId) => { await ready.call(w.store.memory, tableId); stop.abort(new Error('over')); };
    const calling = { store: w.store, gate: gate({ actor }), address: '', turns: { due: () => false, next: () => Promise.resolve() }, limits: w.limits, fetch: () => Promise.reject(new Error()), signal: stop.signal, send: () => Promise.resolve(), onError: () => undefined };
    await expect(carryOutCall('createRecords', { tableId: projects, records: [{}] }, calling, 1)).rejects.toThrow('over');
    expect(w.db.prepare('SELECT count(*) AS n FROM records').get()).toEqual({ n: 0 });
  });
  it('is not carried out after the time is over', async () => {
    const w = scriptWorld({ limits: { seconds: 1 } });
    await w.script(`setInterval(() => void call("createRecords", { tableId: "${projects}", records: [{}] }), 20); await sleep(9000);`);
    const count = w.db.prepare('SELECT count(*) AS n FROM records').get();
    expect(count).not.toEqual({ n: 0 });
    await pause(200);
    expect(w.db.prepare('SELECT count(*) AS n FROM records').get()).toEqual(count);
  });
});
