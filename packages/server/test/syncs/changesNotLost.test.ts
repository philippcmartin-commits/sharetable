import type { Id } from '@sharetable/shared';
import { newId } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { removeOldEvents } from '../../src/data/records/oldEvents.ts';
import { readSync } from '../../src/data/syncs/rows.ts';
import { beginComparison, finishComparison } from '../../src/data/syncs/work.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

let h: House;
beforeAll(async () => { h = await house(); });

/** A field of its own with these values, in a copy that rests. Everything after that happens without the sync. */
async function resting(field: object, values: readonly unknown[]) {
  const { work, clients } = h;
  const { id: tableId, fields: [name, own] } = await h.table(work.base, `Table ${newId('table')}`, [{ name: 'Name', type: 'text', options: {} }, { name: 'Field', ...field }]);
  const rows: Id<'record'>[] = [];
  for (const [index, value] of values.entries()) rows.push(await h.add(work.base, tableId, { [name!]: `Row ${index}`, [own!]: value }));
  const copy = await h.sync([name!, own!], { from: tableId, back: [own!] });
  const turn = (what: 'pause' | 'resume') => work.must('ada', 'POST', `${h.syncsOf(clients)}/${copy.id}/${what}`);
  const copies = (await h.rows(clients, copy.tableId)).map(({ id }) => id);
  await turn('pause');
  return {
    copy, rows, copies,
    inCopy: (index: number, value: unknown) => h.change(clients, copy.tableId, copies[index]!, { [copy.of(own!)]: value }),
    inSource: (index: number, value: unknown) => h.change(work.base, tableId, rows[index]!, { [own!]: value }),
    become: (type: object) => work.must('ada', 'PATCH', `${h.tableOf(work.base, tableId)}/fields/${own!}`, { field: type, acceptLoss: true }),
    goOn: async () => { await turn('resume'); await h.settled(); },
    both: async () => [await h.column(work.base, tableId, own!), await h.column(clients, copy.tableId, copy.of(own!))],
    conflicts: async () => (await h.log(copy.id)).filter(({ kind }) => kind === 'conflict').map(({ record, field: of }) => [record?.id, of?.id]),
    history: async (index: number) => JSON.stringify((await work.must('ada', 'GET', `${h.tableOf(clients, copy.tableId)}/records/${copies[index]!}/history`)).entries.filter(({ via }: { via: string }) => via === 'sync')),
    field: () => copy.of(own!),
  };
}
const TEXT = { type: 'text', options: {} };
const LONG = { type: 'longText', options: {} };
const NUMBER = { type: 'number', options: { precision: 0 } };

describe('a change that people made in the copy before the field gets another type', () => {
  it('reaches the source if only the copy changed, as does an emptied cell', async () => {
    const one = await resting(TEXT, ['before', 'to be emptied', 'untouched']);
    await one.inCopy(0, 'from the copy');
    await one.inCopy(1, null);
    await one.become(LONG);
    await one.goOn();
    expect(await one.both()).toEqual([['from the copy', null, 'untouched'], ['from the copy', null, 'untouched']]);
    expect(await one.conflicts()).toEqual([]);
  });
  it('goes along as a value of the new type, or else the source wins, and log and history say so', async () => {
    const one = await resting(TEXT, ['1', '2', '3']);
    await one.inCopy(0, '10');
    await one.inCopy(1, 'twenty');
    await one.become(NUMBER);
    await one.goOn();
    expect(await one.both()).toEqual([[10, 2, 3], [10, 2, 3]]);
    expect(await one.conflicts()).toEqual([[one.copies[1], one.field()]]);
    expect(await one.history(1)).toMatch(/"from":"twenty","to":2/);
    // The one from before, when the record came.
    expect(await one.history(2)).toMatch(/"from":null,"to":"3"/);
  });
  it('loses against a change in the source, whether that came before or after the other type', async () => {
    const one = await resting(TEXT, ['a', 'b', 'c']);
    for (const index of [0, 1]) await one.inCopy(index, `copy ${index}`);
    await one.inSource(0, 'source 0');
    await one.inSource(2, 'source 2');
    await one.become(LONG);
    await one.inSource(1, 'source 1');
    await one.goOn();
    expect(await one.both()).toEqual([['source 0', 'source 1', 'source 2'], ['source 0', 'source 1', 'source 2']]);
    expect((await one.conflicts()).map(([id]) => id).sort()).toEqual([one.copies[0], one.copies[1]].sort());
    expect(await one.history(0)).toMatch(/"from":"copy 0","to":"source 0"/);
  });
  it('is kept where the type stays and other options are taken away, and lost with its own option', async () => {
    const [open, done, late] = ['Open', 'Done', 'Late'].map((name) => ({ id: newId('option'), name, color: 'blue' }));
    const one = await resting({ type: 'singleSelect', options: { options: [open, done, late] } }, [open!.id, open!.id, late!.id]);
    await one.inCopy(0, done!.id);
    await one.inCopy(1, late!.id);
    await one.become({ type: 'singleSelect', options: { options: [open, done] } });
    await one.goOn();
    for (const side of await one.both()) expect(side.map((cell) => (cell as { id: string } | null)?.id ?? null)).toEqual([done!.id, open!.id, null]);
    expect(await one.conflicts()).toEqual([[one.copies[1], one.field()]]);
  });
  it('counts as a conflict when the history no longer says whether the source changed too', async () => {
    const one = await resting(TEXT, ['before']);
    await one.inCopy(0, 'from the copy');
    await one.become(LONG);
    await removeOldEvents(h.work.db, h.work.clock.ms + 60_000, 0);
    await one.goOn();
    expect(await one.both()).toEqual([['before'], ['before']]);
    expect(await one.conflicts()).toHaveLength(1);
  });
  it('is not forgotten while a comparison is still going on', async () => {
    const one = await resting(TEXT, ['before']);
    const { store } = h.work.running.parts;
    await one.inSource(0, 'in the source');
    const seen = () => readSync(h.work.db, one.copy.id)!.seenSeq;
    const before = seen();
    const begun = beginComparison(store, readSync(h.work.db, one.copy.id)!);
    expect([seen(), begun.seen > before]).toEqual([before, true]);
    finishComparison(store, one.copy.id, { ...begun, asked: 0 });
    expect(seen()).toBe(begun.seen);
  });
});

describe('links that people changed in the copy', () => {
  let firms: { id: Id<'table'>; fields: Id<'field'>[] };
  let [birch, fir]: Id<'record'>[] = [];
  beforeAll(async () => {
    firms = await h.table(h.work.base, 'Firms', [{ name: 'Firm', type: 'text', options: {} }]);
    [birch, fir] = [await h.work.add(firms.id, { [firms.fields[0]!]: 'Birch' }), await h.work.add(firms.id, { [firms.fields[0]!]: 'Fir' })];
  });
  const linked = async (base: string, copy: { tableId: string }, field: string) => (await h.column(base, copy.tableId, field)).map((cell) => ((cell ?? []) as { name: string }[]).map(({ name }) => name));
  const copied = (of: Copy, id: string) => String(h.work.db.prepare('SELECT copy_id FROM sync_pairs WHERE sync_id = ? AND source_id = ?').get(of.id, id)?.['copy_id']);
  const table = async () => {
    const { id, fields: [name, link] } = await h.table(h.work.base, `Orders ${newId('table')}`, [{ name: 'Name', type: 'text', options: {} }, { name: 'For', type: 'link', options: { tableId: firms.id, withReverse: true } }]);
    const reverse = String(h.work.db.prepare("SELECT json_extract(options, '$.reverseFieldId') AS id FROM fields WHERE id = ?").get(link!)?.['id']);
    await h.add(h.work.base, id, { [name!]: 'Order', [link!]: [birch] });
    return { id, name: name!, link: link!, reverse };
  };
  it('are named in the log and the history when the link becomes a text', async () => {
    const orders = await table();
    const names = await h.sync([firms.fields[0]!], { from: firms.id });
    const copy = await h.sync([orders.name, orders.link], { from: orders.id, back: [orders.link] });
    const at = `${h.syncsOf(h.clients)}/${copy.id}`;
    await h.work.must('ada', 'POST', `${at}/pause`);
    const [row] = await h.rows(h.clients, copy.tableId);
    await h.change(h.clients, copy.tableId, row!.id, { [copy.of(orders.link)]: [copied(names, birch!), copied(names, fir!)] });
    await h.work.must('ada', 'PATCH', `${h.tableOf(h.work.base, orders.id)}/fields/${orders.link}`, { field: TEXT, acceptLoss: true });
    await h.work.must('ada', 'POST', `${at}/resume`);
    await h.settled();
    expect(await h.column(h.clients, copy.tableId, copy.of(orders.link))).toEqual(['Birch']);
    expect((await h.log(copy.id)).filter(({ kind }) => kind === 'conflict')).toMatchObject([{ record: { id: row!.id }, field: { id: copy.of(orders.link) } }]);
    const { entries } = await h.work.must('ada', 'GET', `${h.tableOf(h.clients, copy.tableId)}/records/${row!.id}/history`);
    expect(JSON.stringify(entries[0])).toMatch(/"from":"Birch, Fir","to":"Birch"/);
    await h.work.must('ada', 'DELETE', `${h.syncsOf(h.clients)}/${names.id}`);
  });
  it('stay when the other end joins the sync later', async () => {
    const orders = await table();
    const names = await h.sync([firms.fields[0]!], { from: firms.id });
    const copy = await h.sync([orders.name, orders.link], { from: orders.id, back: [orders.link] });
    const at = `${h.syncsOf(h.clients)}/${copy.id}`;
    await h.work.must('ada', 'POST', `${at}/pause`);
    const [row] = await h.rows(h.clients, copy.tableId);
    await h.change(h.clients, copy.tableId, row!.id, { [copy.of(orders.link)]: [copied(names, fir!)] });
    await h.work.must('ada', 'PATCH', `${h.syncsOf(h.clients)}/${names.id}`, { fields: [{ fieldId: firms.fields[0]! }, { fieldId: orders.reverse }] });
    await h.work.must('ada', 'POST', `${at}/resume`);
    await h.settled();
    expect(await linked(h.work.base, { tableId: orders.id }, orders.link)).toEqual([['Fir']]);
    expect(await linked(h.clients, copy, copy.of(orders.link))).toEqual([['Fir']]);
    expect(await linked(h.clients, names, names.of(orders.reverse))).toEqual([[], ['Order']]);
  });
});
