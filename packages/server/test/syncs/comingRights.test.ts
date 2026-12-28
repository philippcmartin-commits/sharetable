import type { Id } from '@sharetable/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

/** A field of the source gets another type, and with it the sync needs another right. Max runs both bases, but the table "Secret" is closed to him. */
let h: House;
let max: Id<'user'>;
let secret: Id<'table'>;
let code: Id<'field'>;
let toSecret: Id<'field'>;
const ALL = ['record.read', 'record.create', 'record.update', 'record.delete', 'view.manage', 'schema.manage', 'access.manage', 'export'];
const path = ({ id }: Copy, what = '') => `${h.syncsOf(h.clients)}/${id}${what}`;
const copyField = ({ tableId, of }: Copy, id: string) => h.work.db.prepare('SELECT f.type, f.options, s.how FROM fields f JOIN sync_fields s ON s.field_id = f.id WHERE f.table_id = ? AND f.id = ?').get(tableId, of(id));
const becomesLookup = async () => {
  await h.work.must('ada', 'PATCH', `${h.tableOf(h.work.base, h.work.tasks)}/fields/${h.work.notes}`, { field: { type: 'lookup', options: { linkFieldId: toSecret, targetFieldId: code, filter: null } }, acceptLoss: true });
  await h.settled();
};

beforeEach(async () => {
  h = await house();
  const { work } = h;
  const table = await h.table(work.base, 'Secret', [{ name: 'Code', type: 'text', options: {} }]);
  [secret, code] = [table.id, table.fields[0]!];
  toSecret = await h.field(work.base, work.tasks, { name: 'S', type: 'link', options: { tableId: secret, withReverse: false, single: false } });
  await work.add(work.tasks, { [work.name]: 'Poster', [work.notes]: 'open', [toSecret]: [await work.add(secret, { [code]: 'REDFOX' })] });
  max = await work.person('max', null);
  const role = (await work.must('ada', 'POST', '/roles', { name: 'Runs a base', rank: 70, permissions: ALL })).id;
  for (const base of [work.base, h.clients]) await h.grant(max, base, role);
  await work.must('ada', 'PUT', `/bases/${work.base}/access`, { principal: { type: 'user', id: max }, scope: { level: 'table', id: secret }, role: 'none' });
  await work.signIn('max');
});

describe('a field that needs more of its keeper from now on', () => {
  it('stays as it was in the copy, with its values, its type and its way', async () => {
    const copy = await h.sync([h.work.name, h.work.notes], { who: 'max' });
    const before = copyField(copy, h.work.notes);
    await becomesLookup();
    expect(await h.view(copy.id)).toMatchObject({ state: 'paused', reason: 'keeper' });
    expect(copyField(copy, h.work.notes)).toEqual(before);
    expect(await h.column(h.clients, copy.tableId, copy.of(h.work.notes))).toEqual(['open']);
    // Whoever has the right gets it.
    await h.work.must('ada', 'POST', path(copy, '/takeOver'));
    await h.settled();
    expect(await h.column(h.clients, copy.tableId, copy.of(h.work.notes))).toEqual(['REDFOX']);
  });
  it('is not settled either by a sync beside it that lacks nothing', async () => {
    const firms = await h.table(h.work.base, 'Firms', [{ name: 'Firm', type: 'text', options: {} }]);
    const copy = await h.sync([h.work.name, h.work.notes], { who: 'max' });
    const beside = await h.sync(firms.fields, { who: 'max', from: firms.id });
    const before = copyField(copy, h.work.notes);
    // Both have something to settle at the same moment.
    await h.work.must('ada', 'PATCH', `${h.tableOf(h.work.base, firms.id)}/fields/${firms.fields[0]}`, { field: { type: 'longText', options: { rich: false } }, acceptLoss: true });
    await becomesLookup();
    expect([(await h.view(copy.id)).state, (await h.view(beside.id)).state]).toEqual(['paused', 'on']);
    expect([copyField(copy, h.work.notes), copyField(beside, firms.fields[0]!)?.['type']]).toEqual([before, 'longText']);
  });
});

describe('a sync that rests while a field changes', () => {
  it('is taken over or let go on only by somebody who sees what it will bring', async () => {
    const copy = await h.sync([h.work.name, h.work.notes]);
    await h.work.must('ada', 'POST', path(copy, '/pause'));
    await becomesLookup();
    expect((await h.view(copy.id, h.clients, 'max')).missing).toContain('sourceFields');
    for (const what of ['/takeOver', '/resume']) await refused(h.work.send('max', 'POST', path(copy, what)), 'notAllowed', /in full/);
    await h.work.must('ada', 'POST', path(copy, '/resume'));
    await h.settled();
    expect(await h.column(h.clients, copy.tableId, copy.of(h.work.notes))).toEqual(['REDFOX']);
  });
});

describe('a field that somebody adds to a sync of somebody else', () => {
  it('goes along as a link if whoever keeps the sync has the linked table there, although it is closed to them', async () => {
    const copy = await h.sync([h.work.name]);
    await h.sync([code], { from: secret });
    await h.work.must('max', 'PATCH', path(copy), { fields: [{ fieldId: h.work.name }, { fieldId: toSecret }] });
    await h.settled();
    expect(copyField(copy, toSecret)?.['how']).toBe('link');
    // They see that something is linked, as in the source, and not what.
    expect(JSON.stringify(await h.rows(h.clients, copy.tableId, 'ada'))).toContain('REDFOX');
  });
});
