import { setTimeout } from 'node:timers/promises';
import type { Id } from '@sharetable/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { house } from '../house.ts';
import type { House } from '../house.ts';

/** Two syncs in opposite directions, and a formula between them that adds one. Nobody does anything after the set-up, and no automation is part of it. */
let h: House;
const text = (name: string) => ({ name, type: 'text', options: {} });
const linkTo = (name: string, tableId: string) => ({ name, type: 'link', options: { tableId, withReverse: false, single: true } });
const lookup = (name: string, linkFieldId: string, targetFieldId: string) => ({ name, type: 'lookup', options: { linkFieldId, targetFieldId, filter: null } });
const events = () => Number(h.work.db.prepare('SELECT count(*) AS n FROM events').get()?.['n']);
/** How much came in the last second, once nothing comes any more or 20 seconds are over. `settled` would never return if there is no end. */
async function grows(): Promise<number> {
  await setTimeout(1500);
  let last = Infinity;
  for (let second = 0; second < 20 && last > 0; second += 1) {
    const before = events();
    await setTimeout(1000);
    last = events() - before;
  }
  return last;
}
beforeEach(async () => { h = await house(); });

describe('a circle of two syncs', () => {
  it('over names that both rename the records they made comes to an end', async () => {
    const { work, clients } = h;
    const goal = await h.table(work.base, 'Goal', [text('Name')]);
    const firms = await h.table(work.base, 'Firms', [text('Firm')]);
    const g = await h.field(work.base, firms.id, linkTo('G', goal.id));
    const said = await h.field(work.base, firms.id, lookup('Said', g, goal.fields[0]!));
    const next = await h.field(work.base, firms.id, { name: 'Next', type: 'formula', options: { formula: `VALUE({${said}} & "") + 1` } });
    await work.must('ada', 'PATCH', h.tableOf(work.base, firms.id), { primaryFieldId: next });
    const goalOne = await work.add(goal.id, { [goal.fields[0]!]: '1' });
    const firm = await work.add(firms.id, { [firms.fields[0]!]: 'Elm', [g]: [goalOne] });
    const link = await h.field(work.base, work.tasks, linkTo('For', firms.id));
    await work.add(work.tasks, { [work.name]: 'Poster', [link]: [firm] });

    const target = await h.table(clients, 'Numbers', [text('Name')]);
    const one = await h.sync([work.name, link]);
    await work.must('ada', 'POST', `${h.syncsOf(clients)}/${one.id}/names`, { namesFieldId: one.of(link), table: { id: target.id }, makes: true, name: 'N' });
    await h.settled();
    const [made] = await h.rows(clients, target.id);
    const own = await h.table(clients, 'Own', [text('Name')]);
    const toNumber = await h.field(clients, own.id, linkTo('Number', target.id));
    await h.add(clients, own.id, { [own.fields[0]!]: 'x', [toNumber]: [made!.id] });

    const two = await h.sync([own.fields[0]!, toNumber], { into: work.base, from: own.id });
    await work.must('ada', 'POST', `${h.syncsOf(work.base)}/${two.id}/names`, { namesFieldId: two.of(toNumber), table: { id: goal.id }, makes: true, name: 'N' });
    await h.settled();
    // The record that the second sync made stands behind the number that the first one follows.
    const second = (await h.rows(work.base, goal.id)).find(({ id }) => id !== goalOne)!;
    await work.change(firm, { [g]: [second.id] }, 'ada', firms.id);
    const last = await grows();
    await h.work.must('ada', 'POST', `${h.syncsOf(clients)}/${one.id}/pause`);
    expect(last).toBe(0);
  });
  it('over formulas on what came through the other sync comes to an end', async () => {
    const { work, clients } = h;
    const a = await h.table(work.base, 'A', [text('Name')]);
    const n = await h.field(work.base, a.id, { name: 'N', type: 'number', options: { precision: 0 } });
    const f = await h.field(work.base, a.id, { name: 'F', type: 'formula', options: { formula: `{${n}} + 1` } });
    const one = await h.sync([a.fields[0]!, f], { from: a.id });
    const rowA = await work.add(a.id, { [a.fields[0]!]: 'a', [n]: 1 });
    await h.settled();
    const [copyA] = await h.rows(clients, one.tableId);
    const b = await h.table(clients, 'B', [text('Name')]);
    const toA = await h.field(clients, b.id, linkTo('To A', one.tableId));
    const seen = await h.field(clients, b.id, lookup('Seen', toA, one.of(f)));
    const passed = await h.field(clients, b.id, { name: 'Passed', type: 'formula', options: { formula: `SUM({${seen}})` } });
    await h.add(clients, b.id, { [b.fields[0]!]: 'b', [toA]: [copyA!.id] });
    const two = await h.sync([b.fields[0]!, passed], { into: work.base, from: b.id });
    const [copyB] = await h.rows(work.base, two.tableId);
    const toB = await h.field(work.base, a.id, linkTo('To B', two.tableId));
    const back = await h.field(work.base, a.id, lookup('Back', toB, two.of(passed)));
    await work.must('ada', 'PATCH', `${h.tableOf(work.base, a.id)}/fields/${f}`, { field: { type: 'formula', options: { formula: `SUM({${back}}) + 1` } } });
    await work.change(rowA, { [toB]: [copyB!.id] }, 'ada', a.id);
    const last = await grows();
    await h.work.must('ada', 'POST', `${h.syncsOf(clients)}/${one.id as Id<'sync'>}/pause`);
    expect(last).toBe(0);
  });
});
