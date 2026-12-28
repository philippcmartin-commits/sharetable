import { newId } from '@sharetable/shared';
import type { OutputRecord, Step, StepOutputs } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { deleteRecords } from '../../src/data/records/write.ts';
import { baseId, eventsAfter, lastSeq, options, p, t, tables, users, where } from '../records/fixture.ts';
import { call, create, from, item, runWorld, say, step, text, update } from './running.ts';

const found = (output: unknown): OutputRecord[] => (output as StepOutputs['findRecords']).records;
const find = (filter: Extract<Extract<Step, { type: 'findRecords' }>['by'], { kind: 'conditions' }>['filter'], limit = 1000, tableId = tables.projects): Step => step({ type: 'findRecords', tableId, limit, by: { kind: 'conditions', filter } });

describe('steps that write', () => {
  it('create, change and delete a record, one after the other', async () => {
    const w = runWorld();
    const first = create(tables.projects, { [p.name]: say('Harbour'), [p.status]: say('Open') });
    const second = update(tables.projects, from(first.id as `stp${string}`, 'id'), { [p.budget]: say('1,200.50') });
    const before = lastSeq(w.db);
    const run = await w.go([first, second]);
    expect(run).toMatchObject({ status: 'succeeded', error: null });
    const [made, changed] = run.steps.map((one) => one.output as OutputRecord & { created?: boolean });
    expect(made).toMatchObject({ created: true, url: `http://localhost/${baseId}/${tables.projects}/${made?.id}`, cells: { [p.name]: 'Harbour', [p.status]: { id: options.open, name: 'Open' }, [p.count]: 0 } });
    expect(changed?.cells[p.budget]).toBe(1200.5);
    expect(run.steps[1]?.input).toEqual({ tableId: tables.projects, recordId: made?.id, fields: { [p.budget]: '1,200.50' } });
    // The automation is the cause, with its place in the chain, and the person who set it off is kept.
    const events = eventsAfter(w.db, before);
    expect(events.map(({ kind }) => kind)).toEqual(['recordCreated', 'recordUpdated']);
    expect(events[0]?.cause).toEqual({ userId: users.ada, via: 'automation', automation: { automationId: w.runs()[0]?.['automation_id'], runId: run.id, depth: 0 } });

    const gone = await w.go([step({ type: 'deleteRecord', tableId: tables.projects, recordId: say(made?.id ?? '') })]);
    expect(gone.steps[0]?.output).toEqual({ id: made?.id });
    expect(w.get(tables.projects, made!.id)).toBeUndefined();
  });
  it('writes only the named fields, and an empty value clears', async () => {
    const w = runWorld();
    const [id = 'rec'] = w.create(tables.projects, { [p.name]: 'A', [p.budget]: 5, [p.status]: options.open, [p.team]: [users.ada] });
    await w.go([update(tables.projects, say(id), { [p.budget]: say(null), [p.status]: say('') })]);
    expect(w.get(tables.projects, id)?.cells).toMatchObject({ [p.name]: 'A', [p.team]: [users.ada] });
    expect([w.cell(tables.projects, id, p.budget), w.cell(tables.projects, id, p.status)]).toEqual([null, null]);
  });
  it('stops at the first failure, keeps what was done and says what is wrong', async () => {
    const w = runWorld();
    const first = create(tables.projects, { [p.name]: say('Stays') });
    const wrong = step({ type: 'updateRecord', tableId: tables.projects, recordId: from(first.id as `stp${string}`), fields: { [p.budget]: say('a lot') } }, undefined, 'Set the budget');
    const run = await w.go([first, wrong, create(tables.projects, { [p.name]: say('Never') })]);
    expect(run.status).toBe('failed');
    expect(run.error).toBe('Change a record (Set the budget): Field “budget”: This text is not a number.');
    expect(run.steps.map((one) => [one.status, one.error])).toEqual([['succeeded', null], ['failed', 'Field “budget”: This text is not a number.'], ['skipped', null]]);
    expect(Object.values(w.db.prepare("SELECT count(*) AS n FROM records WHERE deleted_at IS NULL").get()!)).toEqual([1]);
    expect(w.errors).toEqual([]);
  });
  it('says where a record is that cannot be changed', async () => {
    const w = runWorld();
    const [trashed = 'rec', task = 'rec'] = [...w.create(tables.projects, { [p.name]: 'A' }), ...w.create(tables.tasks, { [t.title]: 'T' })];
    deleteRecords(w.store, w.all, { tableId: tables.projects, ids: [trashed] });
    const errorOf = async (recordId: Parameters<typeof update>[1]) => (await w.go([update(tables.projects, recordId, { [p.name]: say('B') })])).steps[0]?.error;
    expect(await errorOf(say(trashed))).toMatch(/in the trash/);
    expect(await errorOf(say(task))).toMatch(/another table/);
    expect(await errorOf(say(newId('record')))).toMatch(/does not exist/);
    expect(await errorOf(from('trigger', 'id'))).toMatch(/is empty/);
    expect(await errorOf(say([task, trashed]))).toMatch(/has 2/);
    expect(await errorOf(say('Harbour'))).toMatch(/not the ID/);
    // The snapshot of a trashed record is still there for steps that only read it.
    expect((await w.go([create(tables.projects, { [p.name]: from('trigger', 'cells', p.name) })], { id: trashed, cells: { [p.name]: 'A' } })).status).toBe('succeeded');
  });
  it('names a field, table or view that was deleted meanwhile', async () => {
    const w = runWorld();
    const [id = 'rec'] = w.create(tables.projects, { [p.name]: 'A' });
    const drop = (table: string, one: string) => w.store.structure(baseId, () => { w.db.prepare(`UPDATE ${table} SET deleted_at = 'now' WHERE id = ?`).run(one); return { value: null }; });
    drop('fields', p.budget);
    const gone = 'The field “budget” was deleted. Restore it or choose another one in this step.';
    expect((await w.go([update(tables.projects, say(id), { [p.budget]: say(1) })])).steps[0]?.error).toBe(gone);
    expect((await w.go([update(tables.projects, say(id), { [p.name]: from('trigger', 'cells', p.budget) })], { cells: {} })).steps[0]?.error).toBe(gone);
    // The value from the moment of the trigger is still good.
    expect((await w.go([update(tables.projects, say(id), { [p.name]: text(from('trigger', 'cells', p.budget)) })], { cells: { [p.budget]: 7 } })).status).toBe('succeeded');
    expect((await w.go([find(where(p.budget, 'is', '1') as never)])).steps[0]?.error).toBe(gone);
    drop('tables', tables.contracts);
    expect((await w.go([create(tables.contracts, {})])).steps[0]?.error).toMatch(/^The table “Table 2” was deleted/);
    expect((await w.go([step({ type: 'findRecords', tableId: tables.projects, limit: 1, by: { kind: 'view', viewId: newId('view') } })])).steps[0]?.error).toMatch(/^A view this step uses was deleted/);
  });
  it('says nothing about the inside of the program', async () => {
    const w = runWorld({ recalculate: () => { throw new TypeError('secret of the program'); } });
    const run = await w.go([create(tables.projects, {})]);
    expect(run.steps[0]?.error).toBe('Something went wrong in the program itself. The details are in the log of the server.');
    expect(JSON.stringify(run)).not.toContain('secret');
    expect(w.errors).toEqual([expect.any(TypeError)]);
  });
});

describe('finding records', () => {
  it('reads what earlier steps changed, computed fields included', async () => {
    const w = runWorld();
    const [project = 'rec'] = w.create(tables.projects, { [p.name]: 'A' });
    const run = await w.go([create(tables.tasks, { [t.title]: say('T'), [t.project]: say(project) }), find({ match: 'all', items: [{ fieldId: p.count, operator: 'is', value: { expr: call('length', say([project])), timeZone: null } }] })]);
    expect(found(run.steps[1]?.output).map(({ id }) => id)).toEqual([project]);
    expect(run.steps[1]?.input).toEqual({ tableId: tables.projects, limit: 1000, filter: { match: 'all', items: [{ fieldId: p.count, operator: 'is', value: 1 }] } });
  });
  it('gives at most 1,000, the oldest first, or as many as asked for', async () => {
    const w = runWorld();
    for (let part = 0; part < 11; part += 1) w.create(tables.projects, ...Array.from({ length: 100 }, (_, index) => ({ [p.name]: `P${part * 100 + index}` })));
    const all = step({ type: 'findRecords', tableId: tables.projects, limit: 1000, by: { kind: 'conditions', filter: { match: 'all', items: [] } } });
    const count = create(tables.tasks, { [t.title]: text(call('length', from(all.id as `stp${string}`, 'records')), ' ', call('last', call('map', from(all.id as `stp${string}`, 'records'), 'cells', p.name))) });
    const run = await w.go([all, count]);
    expect((run.steps[1]?.output as OutputRecord).cells[t.title]).toBe('1000 P999');
    // Too long for the history, which says how long it was.
    expect(run.steps[0]?.output).toEqual({ cut: true, length: expect.any(Number) as number, start: expect.stringMatching(/^\{"records":\[/) as string });
    expect(found((await w.go([find(where(p.name, 'contains', 'P1') as never, 3)])).steps[0]?.output).map(({ cells }) => cells[p.name])).toEqual(['P1', 'P10', 'P11']);
  });
  it('says so if a condition does not fit its field any more', async () => {
    const run = await runWorld().go([find({ match: 'all', items: [{ fieldId: p.budget, operator: 'contains', value: '1' }] })]);
    expect(run.steps[0]).toMatchObject({ status: 'failed', error: expect.stringMatching(/^Field “budget”: /) as string });
  });
  it('takes conditions and order of a view, but not one that asks who is looking', async () => {
    const w = runWorld();
    w.create(tables.projects, { [p.name]: 'B', [p.status]: options.open }, { [p.name]: 'C', [p.status]: options.done }, { [p.name]: 'A', [p.status]: options.open });
    const view = (filter: unknown, owner: string | null = null) => {
      const id = newId('view');
      const config = { type: 'grid', filter, sort: [{ fieldId: p.name, direction: 'asc' }], group: [], fields: [], color: null, rowHeight: 'short', mayReveal: false };
      w.db.prepare("INSERT INTO views (id, table_id, name, type, config, owner_id, position, created_at) VALUES (?, ?, 'V', 'grid', ?, ?, 1, 't')").run(id, tables.projects, JSON.stringify(config), owner);
      return step({ type: 'findRecords', tableId: tables.projects, limit: 10, by: { kind: 'view', viewId: id } });
    };
    expect(found((await w.go([view(where(p.status, 'is', options.open))])).steps[0]?.output).map(({ cells }) => cells[p.name])).toEqual(['A', 'B']);
    expect((await w.go([view({ match: 'all', items: [{ fieldId: p.owner, operator: 'is', value: { actor: 'currentUser' } }] })])).steps[0]?.error).toMatch(/asks who is looking/);
    expect((await w.go([view(null, users.ada)])).steps[0]?.error).toMatch(/belongs to one person/);
  });
});

describe('lists and groups', () => {
  it('sorts like a view', async () => {
    const w = runWorld();
    const sorted = async (path: string[], direction: 'asc' | 'desc', ...cells: object[]) => {
      const run = await w.go([step({ type: 'sortList', list: from('trigger', 'cells'), by: [{ path, direction }] })], { cells: cells.map((one, nr) => ({ nr, cells: one })) as never });
      return (run.steps[0]?.output as { items: { nr: number }[] }).items.map(({ nr }) => nr);
    };
    expect(await sorted(['cells', p.name], 'asc', { [p.name]: 'P10' }, { [p.name]: 'p9' }, {}, { [p.name]: 'P9' })).toEqual([2, 1, 3, 0]);
    expect(await sorted(['cells', p.budget], 'desc', { [p.budget]: 9 }, { [p.budget]: 10 }, {})).toEqual([1, 0, 2]);
    expect(await sorted(['cells', p.status], 'asc', { [p.status]: { id: options.done, name: 'Done' } }, { [p.status]: { id: options.open, name: 'Open' } })).toEqual([1, 0]);
  });
  it('takes the first branch that matches, "otherwise", or none', async () => {
    const w = runWorld();
    const status = (operator: 'gt' | 'gte', value: number) => ({ match: 'all' as const, items: [{ left: from('trigger', 'cells', p.budget), operator, value }] });
    const branch = (name: string, when: ReturnType<typeof status> | null) => ({ name, description: '', when, steps: [create(tables.projects, { [p.name]: say(name) })] });
    const light = async (budget: number, ...branches: ReturnType<typeof branch>[]) => (await w.go([step({ type: 'conditional', branches })], { cells: { [p.budget]: budget } }));
    const all = [branch('red', status('gt', 100)), branch('yellow', status('gte', 80)), branch('green', null)];
    const made = [];
    for (const budget of [101, 100, 79]) made.push((await light(budget, ...all)).steps.map(({ path, output }) => [path.split('/').length, (output as OutputRecord).cells?.[p.name] ?? output]));
    expect(made).toEqual([[[1, { branch: 0 }], [2, 'red']], [[1, { branch: 1 }], [2, 'yellow']], [[1, { branch: 2 }], [2, 'green']]]);
    expect(await light(10, ...all.slice(0, 2))).toMatchObject({ status: 'succeeded', steps: [{ output: { branch: null } }] });
  });
  it('goes through a list, one item after the other, with branches inside', async () => {
    const w = runWorld();
    const ids = w.create(tables.projects, { [p.name]: 'A', [p.budget]: 1 }, { [p.name]: 'B' }, { [p.name]: 'C', [p.budget]: 3 });
    const all = find({ match: 'all', items: [] });
    const loop = newId('step');
    const clear = update(tables.projects, item(loop, 'id'), { [p.budget]: say(null) });
    const inside = step({ type: 'conditional', branches: [{ name: '', description: '', when: { match: 'all', items: [{ left: item(loop, 'cells', p.budget), operator: 'isNotEmpty' }] }, steps: [clear] }] });
    const run = await w.go([all, step({ type: 'repeat', items: from(all.id as `stp${string}`, 'records'), steps: [inside] }, loop)]);
    expect(run.steps.map(({ path }) => path)).toEqual([all.id, loop, `${loop}/0/${inside.id}`, `${loop}/0/${inside.id}/${clear.id}`, `${loop}/1/${inside.id}`, `${loop}/2/${inside.id}`, `${loop}/2/${inside.id}/${clear.id}`]);
    expect(run.steps[1]?.output).toEqual({ processed: 3 });
    expect(ids.map((id) => w.cell(tables.projects, id, p.budget))).toEqual([null, null, null]);
    expect((await w.go([step({ type: 'repeat', items: from('trigger', 'cells', p.tasks), steps: [clear] }, loop)])).steps.map(({ output }) => output)).toEqual([{ processed: 0 }]);
  });
  it('stops a repeating group at the item that fails', async () => {
    const w = runWorld();
    const loop = newId('step');
    const run = await w.go([step({ type: 'repeat', items: say(['1', 'two', '3']), steps: [create(tables.projects, { [p.budget]: item(loop) })] }, loop)]);
    expect(run.error).toBe('Entry 2 of 3, Create a record: Field “budget”: This text is not a number.');
    expect(run.steps.map(({ status, output }) => [status, (output as { processed?: number } | null)?.processed])).toEqual([['failed', 1], ['succeeded', undefined], ['failed', undefined]]);
  });
  it('has no scripts yet', async () => {
    const run = await runWorld().go([step({ type: 'runScript', code: '1', inputs: { id: say(1) }, secretNames: [], outputs: [] })]);
    expect(run.steps).toMatchObject([{ status: 'failed', input: { id: 1 }, error: 'Scripts are not switched on in this server.' }]);
  });
});
