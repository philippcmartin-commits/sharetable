import { newId } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { commentAt } from '../../src/data/automations/eventDetails.ts';
import { office } from '../automationApi/office.ts';
import type { Office } from '../automationApi/office.ts';
import { wizard } from './files/importing.ts';
import { craft } from './zip/craft.ts';

type Loose = Record<string, unknown>;
let s: Office;
let ben: string;
let w: ReturnType<typeof wizard>;
beforeAll(async () => {
  s = await office();
  const eve = await s.person('eve', null);
  ben = await s.person('ben', null);
  for (const id of [eve, ben]) await s.must('ada', 'PUT', `/workspaces/${s.workspaceId}/access`, { principal: { type: 'user', id }, scope: { level: 'workspace', id: s.workspaceId }, role: id === eve ? 'creator' : 'viewer' });
  await s.signIn('eve'); await s.signIn('ben');
  w = wizard({ send: (method, path, body) => s.send('eve', method, path, body) }, s.workspaceId);
}, 60_000);
const NOW = '2026-12-01T10:00:00.000Z';
const field = (name: string, type = 'text', options: unknown = {}, more: Loose = {}) => ({ id: newId('field'), name, type, options, ...more });
const table = (name: string, fields: { id: string }[], more: Loose = {}) => ({ id: newId('table'), name, primaryFieldId: fields[0]!.id, fields, views: [], records: 0, ...more });
const parcel = (tables: object[], more: Loose = {}) => ({ format: 'sharetable-parcel', version: 1, from: { program: 'By hand', id: null, readAt: NOW }, base: { name: 'Moved in', timeZone: 'UTC' }, people: [], tables, automations: [], interfaces: [], left: [], ...more });
const zip = (one: object | string, lines: Record<string, object[]> = {}) => craft([{ name: 'parcel.json', text: typeof one === 'string' ? one : JSON.stringify(one) }, ...Object.entries(lines).map(([id, some]) => ({ name: `records/${id}.jsonl`, text: some.map((line) => JSON.stringify(line)).join('\n') }))]);
/** The longest time in which the server did nothing else. */
async function gapWhile<T>(work: () => Promise<T>): Promise<{ gap: number; value: T }> {
  let [last, gap] = [performance.now(), 0];
  const timer = setInterval(() => { const now = performance.now(); gap = Math.max(gap, now - last); last = now; }, 5);
  try { return { value: await work(), gap: Math.max(0, gap) }; } finally { clearInterval(timer); gap = Math.max(gap, performance.now() - last); }
}

it('a comment that a file puts under the account of a colleague is marked as imported', async () => {
  const [there, name] = [newId('user'), field('Name')];
  const one = table('Approvals', [name], { records: 1 });
  const { path } = await w.begin({ 'x.zip': zip(parcel([one], { people: [{ id: there, name: 'whoever', email: 'ben@example.com' }] }), { [one.id]: [
    { id: newId('record'), createdAt: '2020-01-01T00:00:00.000Z', createdBy: there, modifiedBy: there, modifiedAt: '2020-01-02T00:00:00.000Z', cells: { [name.id]: 'Pay Eve 5000' }, comments: [{ id: newId('comment'), author: there, at: '2020-01-02T00:00:00.000Z', text: 'Approved, please pay.' }] },
  ] }) });
  const state = await w.start(path);
  expect(state.status).toBe('ready');
  const base = await w.must('GET', `/bases/${state.baseId}`);
  const { records } = await w.must('POST', `/bases/${state.baseId}/tables/${base.tables[0].id}/records/query`, {});
  const comments = await w.must('GET', `/bases/${state.baseId}/tables/${base.tables[0].id}/records/${records[0].id}/comments`);
  expect(comments.comments[0]).toMatchObject({ author: { id: ben }, broughtIn: { by: { name: 'eve' } } });
  // An automation that starts with it gets no author, because the next step would not know that the file said so.
  const id = comments.comments[0].id;
  expect(commentAt(s.db, { kind: 'reactionAdded', at: new Date().toISOString(), subject: { commentId: id, isReply: false, emoji: '👍' } })).toEqual({ id, text: 'Approved, please pay.', authorId: null, isReply: false });
});

describe('a parcel that keeps the server busy', () => {
  it.each([['with as many fields as fit', 20], ['with far too many', Infinity]])('the largest parcel.json, only looked at, %s', async (_, most) => {
    const tables = [];
    let bytes = 0;
    while (bytes < 31_000_000 && tables.length < most) { const one = table('T', Array.from({ length: 1000 }, (_, nr) => field(`F${nr}`))); tables.push(one); bytes += JSON.stringify(one).length; }
    const file = zip(parcel(tables));
    const { path } = await w.begin();
    const { form } = await import('./files/importing.ts');
    const { gap, value } = await gapWhile(() => s.send('eve', 'POST', `${path}/files`, form(file, 'x.zip')));
    await s.send('eve', 'DELETE', path);
    expect(value.status).toBe(most === Infinity ? 400 : 200);
    expect(gap).toBeLessThan(3000);
  }, 120_000);
});
