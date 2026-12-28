import { setTimeout } from 'node:timers/promises';
import type { Id } from '@sharetable/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { from, text as say, update } from '../../automations/running.ts';
import { house } from '../house.ts';
import type { House } from '../house.ts';

/** A circle of two syncs in which something else changes the records as well, so that the count of how often a change was passed on begins again. */
let h: House;
let a: { id: Id<'table'>; fields: Id<'field'>[] };
let rowA: Id<'record'>;
let [sum, mark]: Id<'field'>[] = [];
let ones: string[] = [];
let begin: () => Promise<void>;
const text = (name: string) => ({ name, type: 'text', options: {} });
const linkTo = (name: string, tableId: string) => ({ name, type: 'link', options: { tableId, withReverse: false, single: true } });
const lookup = (name: string, linkFieldId: string, targetFieldId: string) => ({ name, type: 'lookup', options: { linkFieldId, targetFieldId, filter: null } });
const events = () => Number(h.work.db.prepare('SELECT count(*) AS n FROM events').get()?.['n']);
const reasons = () => h.work.db.prepare('SELECT reason FROM syncs ORDER BY seq').all().map((row) => row['reason']);
/** `settled` would never return if there is no end. */
async function ends(): Promise<boolean> {
  for (let time = 0, before = events(); time < 16; time += 1) {
    await setTimeout(700);
    const now = events();
    if (now === before) return true;
    before = now;
  }
  return false;
}

beforeEach(async () => {
  h = await house();
  const { work, clients } = h;
  a = await h.table(work.base, 'A', [text('Name'), text('Mark')]);
  mark = a.fields[1]!;
  sum = await h.field(work.base, a.id, { name: 'F', type: 'formula', options: { formula: '1' } });
  const one = await h.sync([a.fields[0]!, mark, sum], { from: a.id });
  rowA = await work.add(a.id, { [a.fields[0]!]: 'a' });
  await h.settled();
  const [copyA] = await h.rows(clients, one.tableId);
  const b = await h.table(clients, 'B', [text('Name')]);
  const toA = await h.field(clients, b.id, linkTo('To A', one.tableId));
  const seen = await h.field(clients, b.id, lookup('Seen', toA, one.of(sum)));
  const passed = await h.field(clients, b.id, { name: 'Passed', type: 'formula', options: { formula: `SUM({${seen}})` } });
  await h.add(clients, b.id, { [b.fields[0]!]: 'b', [toA]: [copyA!.id] });
  const two = await h.sync([b.fields[0]!, passed], { into: work.base, from: b.id });
  ones = [one.id, two.id];
  const [copyB] = await h.rows(work.base, two.tableId);
  const toB = await h.field(work.base, a.id, linkTo('To B', two.tableId));
  const back = await h.field(work.base, a.id, lookup('Back', toB, two.of(passed)));
  await work.must('ada', 'PATCH', `${h.tableOf(work.base, a.id)}/fields/${sum}`, { field: { type: 'formula', options: { formula: `SUM({${back}}) + 1` } } });
  begin = () => work.change(rowA, { [toB]: [copyB!.id] }, 'ada', a.id);
});

describe('a circle of two syncs comes to an end', () => {
  it('although an automation changes the record in each lap', async () => {
    const { work } = h;
    await work.automation({ type: 'recordUpdated', tableId: a.id, viewId: null, fieldIds: [sum!] }, [update(a.id, from('trigger', 'id'), { [mark!]: say(from('trigger', 'cells', sum!)) })]);
    await begin();
    const isOver = await ends();
    const runs = await work.runs();
    if (!isOver) await work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${ones[0]}/pause`);
    expect(runs.map(({ status }) => status)).toContain('stoppedLoop');
    expect([isOver, reasons()]).toEqual([true, expect.arrayContaining(['circle'])]);
  }, 40_000);
  it('soon after a person stops changing the record', async () => {
    await begin();
    for (let nr = 0; nr < 20; nr += 1) await h.work.change(rowA, { [mark!]: `${nr}` }, 'ada', a.id);
    const isOver = await ends();
    if (!isOver) await h.work.must('ada', 'POST', `${h.syncsOf(h.clients)}/${ones[0]}/pause`);
    expect([isOver, reasons()]).toEqual([true, expect.arrayContaining(['circle'])]);
  }, 40_000);
});
