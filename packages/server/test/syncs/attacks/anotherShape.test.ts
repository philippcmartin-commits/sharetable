import type { Id } from '@sharetable/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { house } from '../house.ts';
import type { Copy, House } from '../house.ts';

/**
 * How a field goes along decides how much of it its keeper has to see: a link that stays one only has to be readable, names have to be readable in full. Here the way
 * changes, and the question is whether anybody asks again before the values are written. Max runs both bases, but "Secret" is closed to him.
 */
let h: House;
let max: Id<'user'>;
let firms: Id<'table'>;
let secret: Id<'table'>;
let [firm, city, link, code]: Id<'field'>[] = [];
const ALL = ['record.read', 'record.create', 'record.update', 'record.delete', 'view.manage', 'schema.manage', 'access.manage', 'export'];
const text = (name: string) => ({ name, type: 'text', options: {} });
const inCopy = () => JSON.stringify(h.work.db.prepare('SELECT r.cells FROM records r JOIN tables t ON t.id = r.table_id WHERE t.base_id = ?').all(h.clients));

beforeEach(async () => {
  h = await house();
  const { work } = h;
  const [firmTable, secretTable] = [await h.table(work.base, 'Firms', [text('Firm'), text('City')]), await h.table(work.base, 'Secret', [text('Code')])];
  [firms, secret] = [firmTable.id, secretTable.id];
  [firm, city, code] = [firmTable.fields[0]!, firmTable.fields[1]!, secretTable.fields[0]!];
  link = await h.field(work.base, work.tasks, { name: 'For', type: 'link', options: { tableId: firms, withReverse: false, single: false } });
  max = await work.person('max', null);
  const role = (await work.must('ada', 'POST', '/roles', { name: 'Runs a base', rank: 70, permissions: ALL })).id;
  for (const base of [work.base, h.clients]) await h.grant(max, base, role);
  await work.must('ada', 'PUT', `/bases/${work.base}/access`, { principal: { type: 'user', id: max }, scope: { level: 'table', id: secret }, role: 'none' });
  await work.signIn('max');
});

describe('a field that gets another type in the source', () => {
  it('a text that becomes a lookup into a table closed to the keeper brings nothing of it', async () => {
    const { work } = h;
    const hidden = await work.add(secret, { [code!]: 'REDFOX' });
    const toSecret = await h.field(work.base, work.tasks, { name: 'S', type: 'link', options: { tableId: secret, withReverse: false, single: false } });
    await work.add(work.tasks, { [work.name]: 'Poster', [work.notes]: 'x', [toSecret]: [hidden] });
    const copy = await h.sync([work.name, work.notes], { who: 'max' });
    await work.must('ada', 'PATCH', `${h.tableOf(work.base, work.tasks)}/fields/${work.notes}`, { field: { type: 'lookup', options: { linkFieldId: toSecret, targetFieldId: code, filter: null } }, acceptLoss: true });
    await h.settled();
    expect((await h.view(copy.id)).state).toBe('paused');
    expect(inCopy()).not.toMatch(/REDFOX/);
  });
  it('a link that leads to a closed table from now on brings no names of it', async () => {
    const { work } = h;
    const elm = await work.add(firms, { [firm!]: 'Elm' });
    const poster = await work.add(work.tasks, { [work.name]: 'Poster', [link!]: [elm] });
    await h.sync([firm!], { who: 'max', from: firms });
    const copy = await h.sync([work.name, link!], { who: 'max' });
    expect((await h.view(copy.id)).fields.map(({ how }) => how)).toEqual(['same', 'link']);
    // What the two tables have in common stays linked, and everything new of the closed one comes after it.
    const hidden = [await work.add(secret, { [code!]: 'Elm' }), await work.add(secret, { [code!]: 'REDFOX' })];
    await work.must('ada', 'PATCH', `${h.tableOf(work.base, work.tasks)}/fields/${link}`, { field: { type: 'link', options: { tableId: secret } }, acceptLoss: true });
    await work.change(poster, { [link!]: hidden });
    await h.settled();
    expect(inCopy()).not.toMatch(/REDFOX/);
    expect((await h.view(copy.id)).state).toBe('paused');
  });
});

describe('a field that somebody else adds to a sync', () => {
  it('is judged by what the one who adds it may see now, not by a sync of theirs that has not noticed yet', async () => {
    const { work } = h;
    const elm = await work.add(firms, { [firm!]: 'Elm', [city!]: 'Bonn' });
    await work.add(work.tasks, { [work.name]: 'Poster', [link!]: [elm] });
    const ofAda: Copy = await h.sync([work.name]);
    await h.sync([city!], { who: 'max', from: firms });
    await work.must('ada', 'PUT', `/bases/${work.base}/access`, { principal: { type: 'user', id: max }, scope: { level: 'table', id: firms }, role: 'none' });
    await work.signIn('max');
    const around = await work.send('max', 'PATCH', `${h.syncsOf(h.clients)}/${ofAda.id}`, { fields: [{ fieldId: work.name }, { fieldId: link }] });
    await h.settled();
    expect(inCopy()).not.toMatch(/Elm/);
    expect(around.status).toBe(403);
  });
});
