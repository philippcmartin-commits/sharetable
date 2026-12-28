import type { Id } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { syncUsesOf } from '../../src/data/syncs/uses.ts';
import type { SyncUse } from '../../src/data/syncs/uses.ts';
import { from, say, update } from '../automations/running.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

let h: House;
let copy: Copy;
let people: Id<'table'>;
let person: Id<'field'>;
let owner: Id<'field'>;
const kinds = (uses: readonly SyncUse[]) => uses.map(({ kind, side, fieldId, other }) => [kind, side, fieldId, other.baseId, other.tableId, other.fieldId]);
const uses = (id: string) => syncUsesOf(h.work.db, id as Id<'field'>);
beforeAll(async () => {
  h = await house();
  const { work } = h;
  ({ id: people, fields: [person] } = await h.table(work.base, 'People', [{ name: 'Person', type: 'text', options: {} }]) as { id: Id<'table'>; fields: [Id<'field'>] });
  owner = await h.field(work.base, work.tasks, { name: 'Owner', type: 'link', options: { tableId: people } });
  const nora = await h.add(work.base, people, { [person]: 'Nora' });
  await work.add(work.tasks, { [work.name]: 'Poster', [work.hours]: 1, [owner]: [nora] });
  copy = await h.sync([work.name, owner], { back: [work.name], conditions: { match: 'all', items: [{ fieldId: work.hours, operator: 'isNotEmpty' }] } });
});

describe('what a table or a field is used for by syncs', () => {
  it('answers for a field of the source, of its conditions and of the names of linked records', () => {
    const { work, clients } = h;
    expect(kinds(uses(work.name))).toEqual([['field', 'source', work.name, clients, copy.tableId, copy.of(work.name)]]);
    expect(kinds(uses(owner))).toEqual([['link', 'source', owner, clients, copy.tableId, copy.of(owner)]]);
    expect(kinds(uses(work.hours))).toEqual([['condition', 'source', work.hours, clients, copy.tableId, null]]);
    expect(kinds(uses(person))).toEqual([['linkedName', 'source', person, clients, copy.tableId, copy.of(owner)]]);
    expect(uses(work.notes)).toEqual([]);
  });
  it('answers for a field of the copy where it comes from and whether it goes back', () => {
    const { work } = h;
    expect(kinds(uses(copy.of(work.name)))).toEqual([['field', 'copy', copy.of(work.name), work.base, work.tasks, work.name]]);
    expect(uses(copy.of(work.name))[0]).toMatchObject({ goesBack: true, how: 'same' });
    expect(uses(copy.of(owner))[0]).toMatchObject({ kind: 'link', goesBack: false, how: 'names' });
  });
  it('answers for a whole table, in both directions, and nothing for one that is gone', () => {
    const { work } = h;
    expect(uses(work.tasks).map(({ kind }) => kind)).toEqual(['table', 'field', 'link', 'condition']);
    expect(uses(copy.tableId).map(({ kind, side }) => [kind, side])).toEqual([['table', 'copy'], ['field', 'copy'], ['link', 'copy']]);
    expect(uses(people).map(({ kind }) => kind)).toEqual(['linkedName']);
    expect([uses('fldDoesNotExist01'), uses('tblDoesNotExist01')]).toEqual([[], []]);
  });
  it('is said before somebody deletes it, and names the other base only to people who can open it', async () => {
    const { work, clients } = h;
    await work.person('sam', 'editor');
    const eve = await work.person('eve', 'owner');
    const said = async (who: string, base: string, id: string): Promise<string> => (await work.must(who, 'GET', `/bases/${base}/uses?id=${id}`)).warnings.join('\n');
    expect(await said('ada', work.base, work.tasks)).toContain('A sync copies this table to “Tasks” in “Clients”');
    expect(await said('ada', work.base, work.hours)).toContain('The sync pauses');
    expect(await said('ada', work.base, people)).toContain('as the name of linked records');
    expect(await said('ada', clients, copy.of(work.name))).toMatch(/fills this field from “Tasks” in “Work”/);
    for (const id of [work.tasks, work.name, work.hours, owner, people]) {
      const words = await said('eve', work.base, id);
      expect(words).toContain('a table in another base');
      expect(words).not.toContain('Clients');
    }
    await h.grant(eve, clients, 'owner');
    await work.must('ada', 'PUT', `/bases/${work.base}/access`, { principal: { type: 'user', id: eve }, scope: { level: 'base', id: work.base }, role: null }).catch(() => undefined);
    await work.signIn('eve');
    expect(await said('eve', clients, copy.tableId)).toContain('A sync fills this table from');
  });
});

describe('what leaves the base', () => {
  it('a snapshot and a restored base have an ordinary table, and the report says so without naming the source', async () => {
    const { work, clients } = h;
    const all = `/bases/${clients}/snapshots`;
    const done = async (move: { id: string }) => { await work.running.parts.moving.settled(); return work.must('ada', 'GET', `/moves/${move.id}`); };
    const { snapshotId } = await done(await work.must('ada', 'POST', all, { name: 'Before' }));
    const { baseId } = await done(await work.must('ada', 'POST', `${all}/${snapshotId}/restore`, {}));
    const { left } = await work.must('ada', 'GET', `/bases/${baseId}/arrival`);
    expect(left).toContainEqual({ where: 'Tasks', what: 'other', how: 'changed', why: 'This table was kept up to date by a sync. Here it is an ordinary table', count: 1 });
    expect(JSON.stringify(left)).not.toContain('Work');
    const [table] = (await work.must('ada', 'GET', `/bases/${baseId}`)).tables;
    expect(table.sync).toBeUndefined();
    const row = (await h.rows(baseId, table.id))[0]!;
    for (const { id, type } of table.fields) if (type === 'text') await h.change(baseId, table.id, row.id, { [id]: 'Free' });
    const move = await done(await work.must('ada', 'POST', `/bases/${clients}/parcel`, {}));
    expect(move.status).toBe('ready');
  });
  it('a duplicate of the copy is an ordinary table, and the sync stays with the original', async () => {
    const { work, clients } = h;
    const { id, warnings } = await work.must('ada', 'POST', `${h.tableOf(clients, copy.tableId)}/duplicate`, {});
    expect(warnings).toEqual([expect.stringContaining('The duplicate is an ordinary table')]);
    expect((await work.must('ada', 'POST', `${h.tableOf(work.base, work.tasks)}/duplicate`, { withRecords: false })).warnings).toEqual([]);
    await work.running.parts.moving.settled();
    const { tableId, status } = await work.must('ada', 'GET', `/moves/${id}`);
    expect(status).toBe('ready');
    const { tables } = await work.must('ada', 'GET', `/bases/${clients}`);
    const twin = tables.find((table: { id: string }) => table.id === tableId);
    expect(twin.sync).toBeUndefined();
    const [row] = await h.rows(clients, tableId);
    await h.change(clients, tableId, row!.id, { [twin.primaryFieldId]: 'Free' });
    await h.settled();
    expect(await h.column(work.base, work.tasks, work.name)).toEqual(['Poster']);
    expect(await h.view(copy.id)).toMatchObject({ state: 'on' });
  });
});

describe('automations in both bases', () => {
  it('that answer each other through a sync stop at the depth limit', async () => {
    const { work, clients } = h;
    const two = await h.table(work.base, 'Loop', [{ name: 'A', type: 'text', options: {} }, { name: 'B', type: 'text', options: {} }]);
    const [a, b] = two.fields as [Id<'field'>, Id<'field'>];
    await h.add(work.base, two.id, { [a]: 'x', [b]: 'x' });
    const loop = await h.sync([a, b], { from: two.id, back: [a, b] });
    const build = async (base: string, tableId: Id<'table'>, seen: Id<'field'>, written: Id<'field'>): Promise<void> => {
      const { id } = await work.must('ada', 'POST', `/bases/${base}/automations`, { name: 'Loop', draft: {
        trigger: { type: 'recordUpdated', tableId, viewId: null, fieldIds: [seen] }, steps: [update(tableId, from('trigger', 'id'), { [written]: { k: 'text', parts: [from('trigger', 'cells', seen), say('.')] } })],
      } });
      await work.must('ada', 'POST', `/bases/${base}/automations/${id}/publish`, { andSwitchOn: true });
    };
    await build(work.base, two.id, a, b);
    await build(clients, loop.tableId, loop.of(b), loop.of(a));
    await h.change(work.base, two.id, (await h.rows(work.base, two.id))[0]!.id, { [a]: 'go' });
    for (let last = -1, now = 0; last !== now;) { last = now; await h.settled(); now = Number(work.db.prepare('SELECT count(*) AS n FROM runs').get()?.['n']); }
    const runs = work.db.prepare('SELECT status, error, depth FROM runs ORDER BY depth').all();
    expect(runs.map(({ depth }) => depth)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(runs.at(-1)).toMatchObject({ status: 'stoppedLoop', error: expect.stringContaining('started each other in a row') });
    expect(String(runs.at(-1)?.['error'])).toContain('an automation in another base');
    expect(await h.column(work.base, two.id, a)).toEqual(await h.column(clients, loop.tableId, loop.of(a)));
  });
});
