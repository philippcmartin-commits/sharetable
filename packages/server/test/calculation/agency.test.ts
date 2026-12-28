import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { cellText } from '../../src/data/cells/text.ts';
import { exportText } from '../../src/data/exports/values.ts';
import { Base, count, formula, ids, link, lookup, number, rollup } from './base.ts';
import type { Spec } from './base.ts';

/** Shapes of formulas as people really write them for time tracking and days off: long, nested, with blanks, lookups and patterns. Names and numbers are invented. */
const T = { clients: newId('table'), months: newId('table'), entries: newId('table'), events: newId('table') };
const c = ids('name', 'billingDay', 'entries', 'thisMonth');
const m = ids('name', 'product', 'fee', 'entries', 'billed', 'left', 'share', 'hours', 'usedShare', 'bigOnes');
const e = ids('name', 'start', 'end', 'typed', 'rate', 'client', 'month', 'expense', 'seconds', 'words', 'amount', 'hours', 'dayOf', 'billingDay', 'period', 'clientCount', 'monthBilled');
const v = ids('title', 'kind', 'who', 'first', 'last', 'part', 'label', 'workdays', 'days', 'when');
const kinds = { holiday: newId('option'), off: newId('option') };
const hours: Spec = ['duration', { format: 'h:mm' }];
const time: Spec = ['dateTime', { format: 'iso', hour12: false, timeZone: null }];
const day: Spec = ['date', { format: 'iso' }];
const as = ([type, options]: Spec, format: unknown): Spec => [type, { ...(options as object), format }];
const monthOf = (date: string, billing: string) => `IF({${date}}, IF({${billing}}, IF(VALUE(DATETIME_FORMAT({${date}}, 'D')) < VALUE(DATETIME_FORMAT({${billing}}, 'D')),
  DATETIME_FORMAT(DATEADD({${date}}, -1, 'month'), 'MMMM YYYY'), DATETIME_FORMAT({${date}}, 'MMMM YYYY')), DATETIME_FORMAT({${date}}, 'MMMM YYYY')), "")`;
const worked = `IF(AND({${e.start}}, {${e.end}}), DATETIME_DIFF({${e.end}}, {${e.start}}, 'seconds'), 0) + IF({${e.typed}}, {${e.typed}}, 0)`;

const agency = (): Base => new Base({
  [T.clients]: {
    [c.name]: ['text'], [c.billingDay]: day, [c.entries]: link(T.entries, e.client, 'to'),
    [c.thisMonth]: formula(`IF({${c.billingDay}}, IF(VALUE(DATETIME_FORMAT(TODAY(), 'D')) < VALUE(DATETIME_FORMAT({${c.billingDay}}, 'D')),\r\n DATETIME_FORMAT(DATEADD(TODAY(), -1, 'month'), 'MMMM YYYY'), DATETIME_FORMAT(TODAY(), 'MMMM YYYY')), "none")`),
  },
  [T.months]: {
    [m.name]: ['text'], [m.product]: ['text'], [m.fee]: ['currency', { precision: 2, symbol: '$' }], [m.entries]: link(T.entries, e.month, 'to'),
    [m.billed]: as(rollup(m.entries, e.amount, 'SUM(values)'), { type: 'currency', options: { precision: 2, symbol: '$' } }),
    [m.left]: as(formula(` {${m.fee}} - {${m.billed}}`), { type: 'currency', options: { precision: 0, symbol: '€' } }),
    [m.share]: as(formula(`IF(OR({${m.fee}} = BLANK(), {${m.fee}} = 0), BLANK(), ({${m.fee}} - {${m.left}}) / {${m.fee}})`), { type: 'percent', options: { precision: 1 } }),
    [m.hours]: as(rollup(m.entries, e.seconds, 'SUM(values)'), { type: 'duration', options: { format: 'h:mm' } }),
    [m.usedShare]: formula(`IF(AND(REGEX_MATCH({${m.product}} & "", "(?i)\\\\d+[\\\\s-]*h(?:ou)?rs?"), VALUE(REGEX_EXTRACT({${m.product}} & "", "(?i)(\\\\d+)[\\\\s-]*h(?:ou)?rs?")) > 0),
      ({${m.hours}} / 3600) / VALUE(REGEX_EXTRACT({${m.product}} & "", "(?i)(\\\\d+)[\\\\s-]*h(?:ou)?rs?")), BLANK())`),
    [m.bigOnes]: count(m.entries, { match: 'all', items: [{ fieldId: e.hours, operator: 'gt', value: 2 }] }),
  },
  [T.entries]: {
    [e.name]: ['text'], [e.start]: time, [e.end]: time, [e.typed]: hours, [e.rate]: number, [e.expense]: ['checkbox'],
    [e.client]: link(T.clients, c.entries, 'from'), [e.month]: link(T.months, m.entries, 'from', true),
    [e.seconds]: formula(`IF(OR({${e.start}}, {${e.end}}, {${e.typed}}), ${worked})`),
    [e.words]: formula(`IF(OR({${e.start}}, {${e.end}}, {${e.typed}}), INT((${worked}) / 3600) & "h " & INT(MOD(${worked}, 3600) / 60) & "m", BLANK())`),
    [e.amount]: formula(`IF({${e.expense}}, {${e.rate}}, {${e.rate}} * ({${e.seconds}} / 3600))`), [e.hours]: formula(`ROUND({${e.seconds}} / 3600, 2)`),
    [e.dayOf]: formula(`IF({${e.start}}, {${e.start}}, BLANK())`), [e.billingDay]: lookup(e.client, c.billingDay), [e.period]: formula(monthOf(e.dayOf, e.billingDay)), [e.clientCount]: count(e.client),
    [e.monthBilled]: lookup(e.month, m.billed),
  },
  [T.events]: {
    [v.title]: ['text'], [v.kind]: ['singleSelect', { options: [{ id: kinds.holiday, name: '🌴 Company day', color: 'green' }, { id: kinds.off, name: '🏝️ Days off', color: 'blue' }] }],
    [v.who]: link(T.clients, null), [v.first]: day, [v.last]: day, [v.part]: ['text'],
    [v.label]: formula(`IF({${v.kind}} = "🌴 Company day", "🌴 " & {${v.title}}, IF({${v.who}}, LEFT({${v.kind}}, 2) & " " & ARRAYJOIN({${v.who}}, ", "), {${v.title}}))`),
    [v.workdays]: formula(`IF(AND({${v.first}}, {${v.last}}), MAX(0, WORKDAY_DIFF({${v.first}}, {${v.last}})), BLANK())`),
    [v.days]: formula(`IF({${v.part}} = "Full day", {${v.workdays}}, IF(OR({${v.part}} = "AM", {${v.part}} = "PM"), 0.5, BLANK()))`),
    [v.when]: formula(`IF(IS_BEFORE({${v.first}}, TODAY()), "🔴 Past", "🟢 Upcoming")`),
  },
});

describe('time tracking', () => {
  it('adds up hours and money over three tables', () => {
    const base = agency();
    const client = base.add(T.clients, { [c.name]: 'Oak', [c.billingDay]: '2026-01-20' });
    const month = base.add(T.months, { [m.name]: 'Oak, December', [m.product]: 'Care plan 10 Hrs', [m.fee]: 1000 });
    const timed = base.add(T.entries, { [e.start]: '2026-12-19T08:00:00.000Z', [e.end]: '2026-12-19T10:15:00.000Z', [e.typed]: 900, [e.rate]: 100, [e.client]: [client], [e.month]: [month] });
    const expense = base.add(T.entries, { [e.start]: '2026-12-20T08:00:00.000Z', [e.rate]: 49.5, [e.expense]: true, [e.client]: [client], [e.month]: [month] });
    const empty = base.add(T.entries, {});
    const of = (id: typeof timed, ...fields: (keyof typeof e)[]) => fields.map((name) => base.cell(T.entries, id, e[name]));
    expect(of(timed, 'seconds', 'words', 'amount', 'hours', 'period', 'clientCount')).toEqual([9000, '2h 30m', 250, 2.5, 'November 2026', 1]);
    expect(of(expense, 'seconds', 'words', 'amount', 'period')).toEqual([0, '0h 0m', 49.5, 'December 2026']);
    expect(of(empty, 'seconds', 'words', 'amount', 'hours', 'period', 'clientCount')).toEqual([null, null, 0, 0, null, 0]);
    expect([m.billed, m.left, m.share, m.hours, m.usedShare, m.bigOnes].map((id) => base.cell(T.months, month, id))).toEqual([299.5, 700.5, 0.2995, 9000, 0.25, 1]);
    // Today is the 25th, so the month of billing has begun.
    expect(base.cell(T.clients, client, c.thisMonth)).toBe('December 2026');
    base.set(T.clients, client, { [c.billingDay]: '2026-01-26' });
    expect(base.cell(T.clients, client, c.thisMonth)).toBe('November 2026');
    expect(of(expense, 'period')).toEqual(['November 2026']);
    expect(base.wrongCells()).toEqual([]);
  });
  it('works out days off', () => {
    const base = agency();
    const who = [base.add(T.clients, { [c.name]: 'Ada' }), base.add(T.clients, { [c.name]: 'Ben' })];
    const off = base.add(T.events, { [v.kind]: kinds.off, [v.who]: who, [v.first]: '2026-12-24', [v.last]: '2026-12-29', [v.part]: 'Full day' });
    const holiday = base.add(T.events, { [v.title]: 'New year', [v.kind]: kinds.holiday, [v.first]: '2027-01-01', [v.part]: 'AM' });
    const of = (id: typeof off) => [v.label, v.workdays, v.days, v.when].map((field) => base.cell(T.events, id, field));
    expect(of(off)).toEqual(['🏝️ Ada, Ben', 4, 4, '🔴 Past']);
    expect(of(holiday)).toEqual(['🌴 New year', null, 0.5, '🟢 Upcoming']);
  });
});

it('a result with a format is shown like a field of that type, also in a lookup and in the file', () => {
  const base = agency();
  const month = base.add(T.months, { [m.fee]: 1000 });
  const entry = base.add(T.entries, { [e.typed]: 9000, [e.rate]: 119.8, [e.month]: [month] });
  const hold = base.store.memory.hold(base.id)!;
  const context = { field: (id: `fld${string}`) => hold.schema.fields.get(id), linkName: () => '', user: () => undefined, file: () => undefined, timeZone: 'Europe/Berlin' };
  const show = (id: `fld${string}`, how: typeof cellText) => how(context.field(id)!, base.cell(T.months, month, id), context);
  expect([m.billed, m.left, m.share, m.hours].map((id) => show(id, cellText))).toEqual(['$299.50', '€701', '30.0%', '2:30']);
  expect([m.billed, m.left, m.share, m.hours].map((id) => show(id, exportText))).toEqual(['299.5', '700.5', '29.95%', '2:30']);
  expect(cellText(context.field(e.monthBilled)!, base.cell(T.entries, entry, e.monthBilled), context)).toBe('$299.50');
  // No format, or one for another type of result: as before.
  expect(show(m.usedShare, cellText)).toBe('');
  const named = { ...context.field(m.billed)!, options: { ...context.field(m.billed)!.options, result: 'text' } } as Parameters<typeof cellText>[0];
  expect(cellText(named, 'abc', context)).toBe('abc');
  hold.release();
});
