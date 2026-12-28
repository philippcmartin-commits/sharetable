import { newId } from '@sharetable/shared';
import type { Expression, Id, Step, StepCondition } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { call, create, from, item, say, step, text, update } from '../automations/running.ts';
import { office } from './office.ts';
import type { Office } from './office.ts';

/* Whole automations as people build them, with plain steps and through the API only. Data is invented. */

type FieldId = Id<'field'>;
interface Made<K extends string> { id: Id<'table'>; f: Record<K, FieldId> }
const colors = (...names: string[]) => ({ options: names.map((name) => ({ id: newId('option'), name, color: 'blue' })) });
async function table<K extends string>(o: Office, name: string, fields: Record<K, { type: string; options?: object }>): Promise<Made<K>> {
  const f = {} as Record<K, FieldId>;
  const [[first], ...others] = Object.entries(fields) as [[K, never], ...[K, { type: string; options?: object }][]];
  const { id } = await o.must('ada', 'POST', `${o.inBase}/tables`, { name, fields: [{ name: first, type: 'text', options: {} }] });
  f[first] = o.db.prepare('SELECT id FROM fields WHERE table_id = ?').get(id)?.['id'] as FieldId;
  for (const [called, { type, options = {} }] of others) f[called] = (await o.must('ada', 'POST', `${o.inBase}/tables/${id}/fields`, { name: called, type, options })).id;
  return { id, f };
}
const when = (left: Expression, operator: StepCondition['operator'], value?: StepCondition['value']) => ({ match: 'all' as const, items: [{ left, operator, ...(value === undefined ? {} : { value }) }] });
const choose = (...branches: [ReturnType<typeof when> | null, Step[]][]): Step => step({ type: 'conditional', branches: branches.map(([condition, steps]) => ({ name: '', description: '', when: condition, steps })) });
const cellsOf = async (o: Office, tableId: string, id: string): Promise<Record<string, unknown>> => (await o.must('ada', 'GET', `${o.records(tableId)}/${id}`)).fields;
const nameOf = (cell: unknown): unknown => (cell as { name?: string } | null | undefined)?.name ?? null;

it('A traffic light: three branches by a formula, and one run for each edit', async () => {
  const o = await office();
  const { id, f } = await table(o, 'Projects', {
    Name: { type: 'text' }, Budget: { type: 'number', options: { precision: 0 } }, Spent: { type: 'number', options: { precision: 0 } },
    Share: { type: 'formula', options: { formula: 'IF({Budget}, {Spent} / {Budget} * 100, 0)' } }, Light: { type: 'singleSelect', options: colors('Green', 'Yellow', 'Red') },
  });
  const share = from('trigger', 'cells', f.Share);
  const light = (name: string) => [update(id, from('trigger', 'id'), { [f.Light]: say(name) })];
  await o.automation({ type: 'recordUpdated', tableId: id, viewId: null, fieldIds: [f.Budget, f.Spent] }, [
    choose([when(share, 'gt', 100), light('Red')], [when(share, 'gte', 80), light('Yellow')], [null, light('Green')]),
  ]);
  const project = await o.add(id, { [f.Name]: 'House' });
  const expected: [Record<string, number>, string][] = [
    [{ [f.Budget]: 1000, [f.Spent]: 100 }, 'Green'], [{ [f.Spent]: 799 }, 'Green'], [{ [f.Spent]: 800 }, 'Yellow'], [{ [f.Spent]: 1000 }, 'Yellow'], [{ [f.Spent]: 1001 }, 'Red'], [{ [f.Budget]: 5000 }, 'Green'],
  ];
  for (const [nr, [fields, color]] of expected.entries()) {
    await o.change(project, fields, 'ada', id);
    await o.settled();
    expect([await cellsOf(o, id, project).then((cells) => nameOf(cells[f.Light])), (await o.runs()).length]).toEqual([color, nr + 1]);
  }
  await o.change(project, { [f.Name]: 'Garden' }, 'ada', id);
  await o.settled();
  expect(await o.runs()).toHaveLength(expected.length);
});

it('B button timer: the first click starts, the second one reads the fresh total, writes it and clears both times', async () => {
  const o = await office();
  const time = { type: 'dateTime', options: { format: 'iso', hour12: false, timeZone: 'UTC' } };
  const { id, f } = await table(o, 'Work', {
    Name: { type: 'text' }, Start: time, End: time, Hours: { type: 'number', options: { precision: 2 } },
    Total: { type: 'formula', options: { formula: 'DATETIME_DIFF({End}, {Start}, "minutes") / 60' } }, Key: { type: 'formula', options: { formula: 'RECORD_ID()' } },
  });
  const itself = from('trigger', 'id');
  const again = step({ type: 'findRecords', tableId: id, limit: 1, by: { kind: 'conditions', filter: { match: 'all', items: [{ fieldId: f.Key, operator: 'contains', value: { expr: itself, timeZone: null } }] } } });
  const timer = await o.automation({ type: 'buttonClicked', tableId: id }, [choose(
    [when(from('trigger', 'cells', f.Start), 'isEmpty'), [update(id, itself, { [f.Start]: call('runTime') })]],
    [null, [update(id, itself, { [f.End]: call('runTime') }), again,
      update(id, itself, { [f.Hours]: call('get', call('first', from(again.id, 'records')), 'cells', f.Total), [f.Start]: say(null), [f.End]: say(null) })]],
  )]);
  const button = (await o.must('ada', 'POST', `${o.inBase}/tables/${id}/fields`, { name: 'Clock', type: 'button', options: { label: 'Clock', color: 'blue', automationId: timer } })).id;
  const work = await o.add(id, { [f.Name]: 'Paint' });
  const click = () => o.send('ada', 'POST', `${o.records(id)}/${work}/clicks`, { fieldId: button });
  const two = await Promise.all([click(), click()]);
  expect(two.map((reply) => reply.status).sort()).toEqual([200, 409]);
  await o.settled();
  const running = await cellsOf(o, id, work);
  expect([running[f.Start], running[f.End] ?? null, running[f.Hours] ?? null]).toEqual(['2026-12-14T09:00:00.000Z', null, null]);
  o.clock.ms += 90 * 60_000;
  expect((await click()).status).toBe(200);
  await o.settled();
  const done = await cellsOf(o, id, work);
  expect([done[f.Start] ?? null, done[f.End] ?? null, done[f.Hours]]).toEqual([null, null, 1.5]);
  expect((await o.runs()).map((run) => run.status)).toEqual(['succeeded', 'succeeded']);
});

it('D again: each return to a status counts one more, and being there already counts nothing', async () => {
  const o = await office();
  const { id, f } = await table(o, 'Drafts', {
    Name: { type: 'text' }, Status: { type: 'singleSelect', options: colors('Draft', 'Revisions', 'Done') }, Rounds: { type: 'number', options: { precision: 0 } },
    Next: { type: 'formula', options: { formula: '{Rounds} + 1' } },
  });
  const [there, other] = [await o.add(id, { [f.Status]: { name: 'Revisions' } }), await o.add(id, { [f.Status]: { name: 'Draft' } })];
  const field = JSON.parse(String(o.db.prepare('SELECT options FROM fields WHERE id = ?').get(f.Status)?.['options'])) as { options: { id: Id<'option'>; name: string }[] };
  const revisions = field.options.find(({ name }) => name === 'Revisions')?.id ?? '';
  await o.automation({ type: 'recordMatches', tableId: id, filter: { match: 'all', items: [{ fieldId: f.Status, operator: 'is', value: revisions }] } }, [
    update(id, from('trigger', 'id'), { [f.Rounds]: from('trigger', 'cells', f.Next) }),
  ]);
  const goes = async (record: string, status: string) => { await o.change(record, { [f.Status]: { name: status } }, 'ada', id); await o.settled(); return (await cellsOf(o, id, record))[f.Rounds] ?? null; };
  await o.change(there, { [f.Name]: 'Only the name' }, 'ada', id);
  await o.settled();
  expect((await cellsOf(o, id, there))[f.Rounds] ?? null).toBeNull();
  expect([await goes(other, 'Revisions'), await goes(other, 'Done'), await goes(other, 'Revisions'), await goes(other, 'Draft'), await goes(other, 'Revisions')]).toEqual([1, 1, 2, 2, 3]);
  expect([await goes(there, 'Done'), await goes(there, 'Revisions')]).toEqual([null, 1]);
});

it('E month record: twenty entries at once end in one record with twenty links, with plain steps', async () => {
  const o = await office();
  const clients = await table(o, 'Clients', { Name: { type: 'text' } });
  const months = await table(o, 'Months', { Name: { type: 'text' }, Client: { type: 'link', options: { tableId: clients.id, single: true } } });
  const entries = await table(o, 'Entries', { Name: { type: 'text' }, Client: { type: 'text' }, Month: { type: 'link', options: { tableId: months.id, single: true } } });
  const back = o.db.prepare("SELECT id FROM fields WHERE table_id = ? AND type = 'link' AND id <> ?").get(months.id, months.f.Client)?.['id'] as FieldId;
  const [north] = [await o.add(clients.id, { [clients.f.Name]: 'North' }), await o.add(clients.id, { [clients.f.Name]: 'South' })];
  const find = (tableId: Id<'table'>, fieldId: FieldId, expr: Expression) => step({ type: 'findRecords', tableId, limit: 1, by: { kind: 'conditions', filter: { match: 'all', items: [{ fieldId, operator: 'is', value: { expr, timeZone: null } }] } } });
  const client = find(clients.id, clients.f.Name, from('trigger', 'cells', entries.f.Client));
  const called = text(from('trigger', 'cells', entries.f.Client), ' 2026-12');
  const month = find(months.id, months.f.Name, called);
  await o.automation({ type: 'recordCreated', tableId: entries.id }, [client, month, choose(
    [when(call('length', from(month.id, 'records')), 'gt', 0), [update(months.id, call('get', call('first', from(month.id, 'records')), 'id'), { [back]: { add: from('trigger', 'id') } })]],
    [null, [create(months.id, { [months.f.Name]: called, [months.f.Client]: call('get', call('first', from(client.id, 'records')), 'id'), [back]: from('trigger', 'id') })]],
  )]);
  const made = await o.must('ada', 'POST', o.records(entries.id), { records: Array.from({ length: 20 }, (_, nr) => ({ fields: { [entries.f.Name]: `Entry ${nr}`, [entries.f.Client]: 'North' } })) });
  await o.settled();
  expect((await o.runs()).map((run) => [run.status, run.error])).toEqual(Array(20).fill(['succeeded', null]));
  const { records } = await o.must('ada', 'POST', `${o.records(months.id)}/query`, {});
  expect(records).toHaveLength(1);
  const ids = (cell: unknown) => (cell as { id: string }[]).map((one) => one.id).sort();
  expect(ids(records[0].fields[back])).toEqual(made.records.map((one: { id: string }) => one.id).sort());
  expect(ids(records[0].fields[months.f.Client])).toEqual([north]);
});

it('F weekday loop: Monday to Friday at six, every record goes through four branches or none', async () => {
  const o = await office();
  const box = { type: 'checkbox' };
  const { id, f } = await table(o, 'Checks', { Kind: { type: 'text' }, One: box, Two: box, Three: box, Four: box });
  const boxes = [['a', f.One], ['b', f.Two], ['c', f.Three], ['d', f.Four]] as const;
  const full = Object.fromEntries(boxes.map(([, field]) => [field, true]));
  const records = await Promise.all(['a', 'b', 'c', 'd', 'e'].map((kind) => o.add(id, { [f.Kind]: kind, ...full })));
  const find = step({ type: 'findRecords', tableId: id, limit: 1000, by: { kind: 'conditions', filter: { match: 'all', items: [] } } });
  const loop = 'stp00000000000001' as const;
  await o.automation({ type: 'schedule', missed: 'runOnceLate', schedule: { every: 'weeks', step: 1, start: '2026-12-01T00:00:00.000Z', weekdays: [1, 2, 3, 4, 5], times: [{ hour: 6, minute: 0 }], timeZone: 'America/Mexico_City' } }, [
    find, step({ type: 'repeat', items: from(find.id, 'records'), steps: [
      choose(...boxes.map(([kind, field]): [ReturnType<typeof when>, Step[]] => [when(item(loop, 'cells', f.Kind), 'is', kind), [update(id, item(loop, 'id'), { [field]: say(null) })]])),
    ] }, loop),
  ]);
  const at = async (time: string) => { o.clock.ms = Date.parse(time); await o.signIn('ada'); o.running.parts.automations.schedule(); await o.settled(); return (await o.runs()).length; };
  expect(await at('2026-12-14T11:59:59.000Z')).toBe(0);
  expect(await at('2026-12-14T12:00:01.000Z')).toBe(1);
  for (const [nr, record] of records.entries()) {
    const cells = await cellsOf(o, id, record);
    expect(boxes.map(([, field]) => cells[field] === true)).toEqual(boxes.map((_, place) => place !== nr));
  }
  // Friday is the 18th. On Saturday and Sunday nothing runs.
  const rest: number[] = [];
  for (const date of ['15', '16', '17', '18', '19', '20', '21']) rest.push(await at(`2026-12-${date}T12:00:01.000Z`));
  expect(rest).toEqual([2, 3, 4, 5, 5, 5, 6]);
  expect((await o.runs()).every((run) => run.status === 'succeeded' && !run.late)).toBe(true);
});
