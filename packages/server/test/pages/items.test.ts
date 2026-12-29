import { beforeEach, describe, expect, it } from 'vitest';
import { DASHBOARD_MOST, newId } from '@toastable/shared';
import type { FilterGroup, Id, ItemAnswer } from '@toastable/shared';
import { refused } from '../automationApi/office.ts';
import { dashboard, list, source, studio, when } from './studio.ts';
import type { Studio } from './studio.ts';

type FieldId = Id<'field'>;
let o: Studio;
beforeEach(async () => { o = await studio(); });
const COUNT = { how: 'count', fieldId: null };
const chart = (groupBy: FieldId, more: object = {}, used: FieldId[] = []) => ({ kind: 'chart', source: source(o.tasks, [groupBy, ...used].map((fieldId) => ({ fieldId, shown: false }))), measure: COUNT, shape: 'bar', groupBy, splitBy: null, interval: null, ...more });
const ask = (page: string, item: number, filter: FilterGroup | null = null, who = 'guest') => o.send(who, 'POST', `${o.at(page)}/items/${item}`, { filter });
async function answer(page: string, item = 0, filter: FilterGroup | null = null): Promise<any> {
  const { status, body } = await ask(page, item, filter);
  expect(status, JSON.stringify(body)).toBe(200);
  return body as ItemAnswer;
}
/** Each group with its value, of a chart with one series. */
const bars = ({ groups, values }: any): [string, number | null][] => groups.map((one: any, at: number) => [one.isRest ? 'REST' : one.key === null ? 'EMPTY' : one.name || String(one.key), values[0][at]]);
const add = (rows: object[], tableId: string = o.tasks) => o.must('ada', 'POST', o.records(tableId), { records: rows.map((fields) => ({ fields })) }).then(({ records }) => records.map((one: { id: string }) => one.id) as Id<'record'>[]);
const optionsOf = (fieldId: string) => JSON.parse(String(o.db.prepare('SELECT options FROM fields WHERE id = ?').get(fieldId)?.['options'])).options as { id: string; name: string; color: string }[];

describe('numbers', () => {
  it('counts, adds, averages and finds the smallest and largest, of numbers and of dates', async () => {
    const day = await o.field(o.tasks, 'Day', 'date', { format: 'iso' });
    await add([{ [o.hours]: 0.1, [day]: '2026-03-02' }, { [o.hours]: 0.2, [day]: '2025-12-31' }, { [o.name]: 'Neither' }]);
    const number = (how: string, fieldId: FieldId | null) => ({ kind: 'number', source: source(o.tasks, fieldId ? [{ fieldId, shown: false }] : []), measure: { how, fieldId } });
    const page = await o.page(dashboard(number('count', null), number('sum', o.hours), number('average', o.hours), number('min', o.hours), number('max', o.hours), number('min', day), number('max', day)));
    const all = await Promise.all([0, 1, 2, 3, 4, 5, 6].map((item) => answer(page, item)));
    expect(all.map(({ kind, value, count }) => [kind, value, count])).toEqual([3, 0.3, 0.15, 0.1, 0.2, '2025-12-31', '2026-03-02'].map((value) => ['number', value, 3]));
  });
  it('says that there was nothing to measure, which is not the same as zero', async () => {
    const page = await o.page(dashboard({ kind: 'number', source: source(o.tasks, [o.hours]), measure: { how: 'sum', fieldId: o.hours } }, { kind: 'number', source: source(o.tasks, []), measure: COUNT }));
    expect(await answer(page)).toMatchObject({ value: null, count: 0 });
    expect(await answer(page, 1)).toMatchObject({ value: 0, count: 0 });
  });
});

describe('groups', () => {
  it('options in the order of the field with their colours, and the empty ones behind them', async () => {
    const [open, done] = optionsOf(o.status);
    await add([{ [o.status]: done?.id, [o.hours]: 5 }, {}, { [o.status]: open?.id, [o.hours]: 1 }, { [o.status]: open?.id }, {}]);
    const page = await o.page(dashboard(chart(o.status), chart(o.status, { measure: { how: 'sum', fieldId: o.hours }, order: 'largest' }, [o.hours])));
    expect(await answer(page)).toMatchObject({
      kind: 'chart', count: 5, series: [], values: [[2, 1, 2]],
      groups: [{ key: open?.id, name: 'Open', color: 'blue' }, { key: done?.id, name: 'Done', color: 'blue' }, { key: null, name: '', color: null }],
    });
    expect(bars(await answer(page, 1))).toEqual([['Done', 5], ['Open', 1], ['EMPTY', null]]);
  });
  it('a record with several values counts in each of its groups, once', async () => {
    const tags = await o.field(o.tasks, 'Tags', 'multiSelect', { options: ['a', 'b', 'c'].map((name) => ({ id: newId('option'), name, color: 'red' })) });
    const [a, b] = optionsOf(tags).map((one) => one.id);
    await add([{ [tags]: [a, b] }, { [tags]: [b] }, {}]);
    const result = await answer(await o.page(dashboard(chart(tags))));
    expect([bars(result), result.count]).toEqual([[['a', 1], ['b', 2], ['EMPTY', 1]], 3]);
  });
  it('linked records, people, texts, numbers and check marks by name', async () => {
    const link = await o.link(o.tasks, o.log, 'Entries');
    const who = await o.field(o.tasks, 'Who', 'singleUser');
    const tick = await o.field(o.tasks, 'Tick', 'checkbox');
    const [zoo, art] = await add([{ [o.entry]: 'Zoo' }, { [o.entry]: 'Art' }], o.log);
    const ada = o.db.prepare("SELECT id FROM users WHERE name = 'Ada'").get()?.['id'];
    await add([{ [link]: [zoo, art], [who]: ada, [o.name]: 'b', [o.hours]: 10, [tick]: true }, { [link]: [zoo], [o.name]: 'a', [o.hours]: 2 }, { [o.name]: 'a' }]);
    const page = await o.page(dashboard(...[link, who, o.name, o.hours, tick].map((field) => chart(field))));
    expect(await Promise.all([0, 1, 2, 3, 4].map(async (item) => bars(await answer(page, item))))).toEqual([
      [['Art', 1], ['Zoo', 2], ['EMPTY', 1]], [['Ada', 1], ['EMPTY', 2]], [['a', 2], ['b', 1]], [['2.0', 1], ['10.0', 1], ['EMPTY', 1]], [['Not checked', 2], ['Checked', 1]],
    ]);
  });
  it('dates by day, week, month, quarter and year, in the time zone that the field shows', async () => {
    const at = await o.field(o.tasks, 'At', 'dateTime', { format: 'iso', hour12: false, timeZone: null });
    // In Berlin the first one is in the new year already, and the second one in the next month.
    await add([{ [at]: '2025-12-31T23:30:00.000Z' }, { [at]: '2026-06-30T22:00:00.000Z' }, { [at]: '2026-06-30T21:59:00.000Z' }, { [at]: '2026-01-04T12:00:00.000Z' }]);
    const intervals = ['day', 'week', 'month', 'quarter', 'year'];
    const page = await o.page(dashboard(...intervals.map((interval) => chart(at, { interval }))));
    expect(await Promise.all(intervals.map(async (_, item) => bars(await answer(page, item))))).toEqual([
      [['2026-01-01', 1], ['2026-01-04', 1], ['2026-06-30', 1], ['2026-07-01', 1]], [['2025-12-29', 2], ['2026-06-29', 2]],
      [['2026-01-01', 2], ['2026-06-01', 1], ['2026-07-01', 1]], [['2026-01-01', 2], ['2026-04-01', 1], ['2026-07-01', 1]], [['2026-01-01', 4]],
    ]);
    // With a zone of its own, the groups are the days that its cells show.
    await o.must('ada', 'PATCH', `/bases/${o.base}/tables/${o.tasks}/fields/${at}`, { field: { type: 'dateTime', options: { format: 'iso', hour12: false, timeZone: 'UTC' } } });
    expect(bars(await answer(page))).toEqual([['2025-12-31', 1], ['2026-01-04', 1], ['2026-06-30', 2]]);
  });
  it('a second field makes series, each with a value for every group', async () => {
    const [open, done] = optionsOf(o.status);
    await add([{ [o.name]: 'a', [o.status]: open?.id, [o.hours]: 1 }, { [o.name]: 'a', [o.status]: open?.id, [o.hours]: 2 }, { [o.name]: 'b', [o.status]: done?.id, [o.hours]: 4 }, { [o.name]: 'b' }]);
    const split = { splitBy: o.status, shape: 'stackedBar' };
    const page = await o.page(dashboard(chart(o.name, split, [o.status]), chart(o.name, { ...split, measure: { how: 'average', fieldId: o.hours } }, [o.status, o.hours])));
    const counted = await answer(page);
    expect([counted.groups.map((one: any) => one.name), counted.series.map((one: any) => one.name), counted.values]).toEqual([['a', 'b'], ['Open', 'Done', ''], [[2, 0], [0, 1], [0, 1]]]);
    expect((await answer(page, 1)).values).toEqual([[1.5, null], [null, 4], [null, null]]);
  });
  it('puts the smallest together when there are too many, but of dates the oldest', async () => {
    const day = await o.field(o.tasks, 'Day', 'date', { format: 'iso' });
    const start = Date.parse('2025-01-01');
    // The newest have the fewest hours, so that keeping the largest would be seen.
    const many = DASHBOARD_MOST.groups + 5;
    const rows = Array.from({ length: many }, (_, at) => ({ [o.name]: `n${at}`, [o.hours]: many - at, [day]: new Date(start + at * 86_400_000).toISOString().slice(0, 10) }));
    for (let from = 0; from < rows.length; from += 50) await add(rows.slice(from, from + 50));
    const sum = { measure: { how: 'sum', fieldId: o.hours } };
    const page = await o.page(dashboard(chart(o.name, { ...sum, order: 'largest' }, [o.hours]), chart(day, { ...sum, interval: 'day' }, [o.hours]), chart(day, { ...sum, interval: 'year', splitBy: o.name }, [o.hours, o.name])));
    const [named, dated, split] = [bars(await answer(page)), bars(await answer(page, 1)), await answer(page, 2)];
    expect([named.length, named[0], named.at(-1)]).toEqual([DASHBOARD_MOST.groups, ['n0', 205], ['REST', 1 + 2 + 3 + 4 + 5 + 6]]);
    expect([dated.length, dated[0], dated.at(-2)?.[1], dated.at(-1)]).toEqual([DASHBOARD_MOST.groups, ['2025-01-07', 199], 1, ['REST', 205 + 204 + 203 + 202 + 201 + 200]]);
    expect([split.series.length, split.series.at(-1).isRest, split.values.flat().reduce((all: number, one: number) => all + one, 0)]).toEqual([DASHBOARD_MOST.series, true, 205 * 103]);
  });
});

describe('rights', () => {
  const total = async (page: string, item = 0) => (await answer(page, item)).count;
  it('counts only records that the page and the rules of the reader leave', async () => {
    await add([{ [o.name]: 'a', [o.hours]: 1 }, { [o.name]: 'b', [o.hours]: 2 }, { [o.name]: 'c', [o.hours]: 3 }]);
    const page = await o.page(dashboard({ kind: 'number', source: source(o.tasks, [o.name], { filter: when(o.name, 'isNot', 'a') }), measure: COUNT }));
    expect(await total(page)).toBe(2);
    await o.fieldRule('guest', o.notes, 'hidden');
    await o.recordRule('guest', o.tasks, when(o.hours, 'lt', 3));
    expect(await total(page)).toBe(1);
  });
  it('a reader can filter by what is shown and by nothing else, and a hidden field answers like one that never was', async () => {
    await add([{ [o.name]: 'a', [o.hours]: 1 }, { [o.name]: 'b', [o.hours]: 2 }]);
    const page = await o.page(dashboard({ kind: 'number', source: source(o.tasks, [o.name, { fieldId: o.hours, shown: false }]), measure: { how: 'sum', fieldId: o.hours } }));
    expect((await answer(page, 0, when(o.name, 'is', 'b'))).value).toBe(2);
    const [unshown, foreign, never] = [await ask(page, 0, when(o.hours, 'gt', 1)), await ask(page, 0, when(o.notes, 'isEmpty')), await ask(page, 0, when('fldAAAAAAAAAAAAAA', 'isEmpty'))];
    expect(unshown.code).toBe('notFound');
    for (const one of [unshown, foreign]) expect({ ...one.body.error, requestId: '' }).toEqual({ ...never.body.error, requestId: '' });
  });
  it('a rule that hides the field which is measured or grouped closes the chart', async () => {
    await add([{ [o.hours]: 1, [o.name]: 'a' }]);
    const shown = { source: source(o.tasks, [o.name, o.hours]) };
    const page = await o.page(dashboard(chart(o.name, { ...shown, measure: { how: 'sum', fieldId: o.hours } }), { kind: 'number', ...shown, measure: { how: 'max', fieldId: o.hours } }, chart(o.name, shown)));
    await answer(page);
    await o.fieldRule('guest', o.hours, 'hidden');
    await refused(ask(page, 0), 'notFound');
    await refused(ask(page, 1), 'notFound');
    await answer(page, 2);
  });
  it('linked records that a rule hides are no groups', async () => {
    const link = await o.link(o.tasks, o.log, 'Entries');
    const [zoo, art] = await add([{ [o.entry]: 'Zoo' }, { [o.entry]: 'Art' }], o.log);
    await add([{ [link]: [zoo, art] }, { [link]: [art] }]);
    const page = await o.page(dashboard(chart(link)));
    await o.recordRule('guest', o.log, when(o.entry, 'is', 'Zoo'));
    expect(bars(await answer(page))).toEqual([['Zoo', 1], ['EMPTY', 1]]);
  });
  it('only numbers and charts, only published ones, and drafts only for builders who have the base', async () => {
    const page = await o.page(dashboard({ kind: 'text', text: 'Hello' }, { kind: 'list', source: source(o.tasks, [o.name]), layout: { as: 'gallery', coverFieldId: null } }, chart(o.status)));
    const lists = await o.page(list(source(o.tasks, [o.name])));
    // What is being built now is no answer for readers yet.
    await o.save(page, dashboard({ kind: 'text', text: 'Hello' }, { kind: 'number', source: source(o.tasks, []), measure: COUNT }, chart(o.name)));
    await add([{ [o.name]: 'Secret name' }]);
    expect(bars(await answer(page, 2))).toEqual([['EMPTY', 1]]);
    for (const item of [0, 1, 3, 99]) await refused(ask(page, item), 'notFound');
    await refused(o.send('guest', 'POST', `${o.at(page)}/items/100`, {}), 'notFound');
    await refused(o.send('guest', 'POST', `${o.at(page)}/items/-1`, {}), 'notFound');
    await refused(ask(lists, 0), 'notFound');
    const { id } = await o.draft(dashboard(chart(o.status)));
    await refused(ask(id, 0), 'notFound');
    const inDraft = (who: string) => o.send(who, 'POST', `${o.at(id)}/items/0?draft=1`, {});
    await refused(inDraft('guest'), 'notFound');
    expect((await inDraft('ada')).status).toBe(200);
    await o.role('guest', 'interface', o.portal, 'owner');
    await refused(inDraft('guest'), 'notFound');
    await o.person('bo', 'creator');
    expect((await inDraft('bo')).status).toBe(200);
    await o.fieldRule('bo', o.status, 'hidden');
    await refused(inDraft('bo'), 'notFound');
  });
});
