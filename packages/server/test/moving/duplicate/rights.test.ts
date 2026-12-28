import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { refused } from '../../automationApi/office.ts';
import { studio, when } from '../../pages/studio.ts';
import type { Studio } from '../../pages/studio.ts';
import { copying, during } from './copying.ts';

let s: Studio;
let c: ReturnType<typeof copying>;
let link: Id<'field'>;
beforeEach(async () => {
  s = await studio();
  c = copying(s);
  link = await s.link(s.tasks, s.log, 'Entries');
  await s.add(s.tasks, { [s.name]: 'Open one', [s.notes]: 'the salary is 5000', [s.hours]: 2, [link]: [await s.add(s.log, { [s.entry]: 'Yes' })] });
  await s.person('bob', 'creator');
  await s.person('eve', 'editor');
}, 30_000);
afterEach(() => { vi.restoreAllMocks(); });
const table = (who: string, tableId: string = s.tasks, body: object = {}) => s.send(who, 'POST', `${s.inBase}/tables/${tableId}/duplicate`, body);
const field = (who: string, fieldId: string, tableId: string = s.tasks) => s.send(who, 'POST', `${s.inBase}/tables/${tableId}/fields/${fieldId}/duplicate`, {});
const count = () => ['tables', 'fields', 'records', 'moves'].map((name) => c.rows(`SELECT count(*) AS n FROM ${name}`)[0]?.['n']);

describe('who may copy a table', () => {
  it('somebody who changes the structure and sees all of it', async () => {
    await refused(table('eve'), 'notAllowed');
    expect(await c.finished('bob', (await table('bob')).body)).toMatchObject({ status: 'ready', kind: 'table', baseId: s.base });
    // Only the one who began it knows about it.
    const { id } = (await table('bob')).body;
    await refused(s.send('ada', 'GET', `/moves/${id}`), 'notFound');
  });
  it.each<[string, () => Promise<unknown>, RegExp]>([
    ['a field of it', () => s.fieldRule('bob', s.notes, 'hidden'), /every field/],
    ['some of its records', () => s.recordRule('bob', s.tasks, when(s.name, 'contains', 'x')), /only some records/],
    ['the field on the other side of a link', async () => { await s.fieldRule('bob', c.fields(s.tasks)['Entries']?.['options'].reverseFieldId, 'hidden'); }, /links to a table that you cannot change/],
    ['a field that a lookup shows', async () => { await s.field(s.tasks, 'Said', 'lookup', { linkFieldId: link, targetFieldId: s.entry }); await s.fieldRule('bob', s.entry, 'hidden'); }, /cannot see/],
  ])('not somebody who does not see %s', async (_, hide, words) => {
    await hide();
    const before = count();
    await refused(table('bob'), 'notAllowed', words);
    await refused(table('bob', s.tasks, { withRecords: false }), 'notAllowed', words);
    expect(count()).toEqual(before);
  });
  it('not somebody who may only change that table, or not the one it links to', async () => {
    await s.person('tom', null);
    await s.role('tom', 'table', s.tasks, 'creator');
    await refused(table('tom'), 'notAllowed', /cannot add tables/);
    await s.role('bob', 'table', s.log, 'editor');
    await refused(table('bob'), 'notAllowed', /cannot change/);
    await s.role('bob', 'table', s.log, 'none');
    await refused(table('bob'), 'notAllowed');
    // For somebody who doesn't know the table it is not there.
    expect((await table('bob', s.log)).body.error).toEqual((await table('bob', newId('table'))).body.error);
  });
  it('nobody while looking at the base as somebody else', async () => {
    await s.must('ada', 'POST', `${s.inBase}/view-as`, { userId: s.people.get('bob') });
    await refused(table('ada'), 'notAllowed');
    await refused(field('ada', s.notes), 'notAllowed');
  });
  it.each<[string, () => Promise<unknown>]>([
    ['a field is hidden from them', () => s.fieldRule('bob', s.notes, 'hidden')],
    ['their role is taken away', () => s.role('bob', 'base', s.base, 'editor')],
    ['their role is left to them on this table only', async () => { await s.role('bob', 'table', s.tasks, 'creator'); await s.role('bob', 'table', s.log, 'creator'); await s.role('bob', 'base', s.base, 'editor'); }],
    ['the table goes to the trash', () => s.must('ada', 'DELETE', `${s.inBase}/tables/${s.tasks}`)],
    ['a field is gone for good', async () => { await s.remove(s.tasks, s.hours); s.running.parts.store.db.prepare('DELETE FROM fields WHERE id = ?').run(s.hours); }],
    ['the table on the other side goes', () => s.must('ada', 'DELETE', `${s.inBase}/tables/${s.log}`)],
  ])('and it ends when meanwhile %s', async (_, change) => {
    const before = count();
    during(change);
    const { id } = (await table('bob')).body;
    await s.running.parts.moving.settled();
    expect(c.rows('SELECT status, problem, table_id FROM moves WHERE id = ?', id)).toEqual([{ status: 'failed', problem: 'changed', table_id: null }]);
    expect(count()[0]).toBe(before[0]);
    expect(c.rows('SELECT (SELECT count(*) FROM bases WHERE arriving = 1) + (SELECT count(*) FROM fields WHERE table_id NOT IN (?, ?)) AS n', s.tasks, s.log)).toEqual([{ n: 0 }]);
    expect(count()[2]).toBe(before[2]);
  });
});

describe('who may copy a field', () => {
  it('somebody who changes the structure and sees every record', async () => {
    await refused(field('eve', s.notes), 'notAllowed');
    expect((await field('bob', s.notes)).status).toBe(200);
    await s.recordRule('bob', s.tasks, when(s.name, 'contains', 'x'));
    await refused(field('bob', s.name), 'notAllowed');
  });
  it('a hidden one answers like one that is not there, and a link needs the right to change the other table', async () => {
    await s.fieldRule('bob', s.notes, 'hidden');
    expect((await field('bob', s.notes)).body.error).toEqual((await field('bob', newId('field'))).body.error);
    await s.role('bob', 'table', s.log, 'editor');
    await refused(field('bob', link), 'notAllowed', /cannot change/);
  });
  it('and it ends when meanwhile the field is hidden from them', async () => {
    const before = count();
    during(() => s.fieldRule('bob', s.notes, 'hidden'));
    await refused(field('bob', s.notes), 'notFound');
    expect(count()).toEqual(before);
    expect(JSON.stringify(c.records(s.tasks)).match(/salary/g)).toHaveLength(1);
  });
});
