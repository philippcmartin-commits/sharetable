import type { Id } from '@sharetable/shared';
import { newId } from '@sharetable/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { purgeTrash } from '../../src/data/structure/purge.ts';
import { refused } from '../automationApi/office.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

let h: House;
let copy: Copy;
const field = (id: string) => { const row = h.work.db.prepare('SELECT type, options, deleted_at FROM fields WHERE id = ?').get(id); return { type: row?.['type'], options: JSON.parse(String(row?.['options'])), gone: row?.['deleted_at'] !== null }; };
const inSource = (fieldId: string, body: object) => h.work.must('ada', 'PATCH', `${h.tableOf(h.work.base, h.work.tasks)}/fields/${fieldId}`, { ...body, acceptLoss: true });
const namesOf = (id: string): string[] => field(id).options.options.map((one: { name: string }) => one.name);

describe('what changes about the fields', () => {
  let effort: Id<'field'>;
  beforeAll(async () => {
    h = await house();
    const { work } = h;
    await work.add(work.tasks, { [work.name]: 'Poster', [work.notes]: '12', [work.hours]: 1.5 });
    effort = await h.field(work.base, work.tasks, { name: 'Double', type: 'formula', options: { formula: `{Hours} * 2` } });
    copy = await h.sync([work.name, work.notes, work.hours, work.status, effort], { back: [work.name, work.status], mayAddOptions: true });
  });

  it('follows the source with type and values, and says so in the log', async () => {
    await inSource(h.work.notes, { field: { type: 'number', options: { precision: 0 } } });
    await h.settled();
    expect(field(copy.of(h.work.notes)).type).toBe('number');
    expect(await h.column(h.clients, copy.tableId, copy.of(h.work.notes))).toEqual([12]);
    expect((await h.log(copy.id)).some((entry) => entry.kind === 'followed' && entry.field?.id === copy.of(h.work.notes))).toBe(true);
    const before = h.events(copy.tableId);
    h.work.running.parts.syncs.tick();
    await h.settled();
    expect(h.events(copy.tableId)).toBe(before);
  });
  it('brings the new result of a formula', async () => {
    expect(await h.column(h.clients, copy.tableId, copy.of(effort))).toEqual([3]);
    await inSource(effort, { field: { type: 'formula', options: { formula: `{Hours} * 10` } } });
    await h.settled();
    expect(await h.column(h.clients, copy.tableId, copy.of(effort))).toEqual([15]);
  });
  it('takes new options in both directions, and never one that was removed in the source', async () => {
    const { options } = field(h.work.status);
    await inSource(h.work.status, { field: { type: 'singleSelect', options: { options: [...options.options, { id: newId('option'), name: 'Waiting', color: 'red' }] } } });
    await h.settled();
    expect(namesOf(copy.of(h.work.status))).toEqual(['Open', 'Done', 'Waiting']);
    const own = newId('option');
    const now = field(copy.of(h.work.status)).options.options;
    await h.work.must('ada', 'PATCH', `${h.tableOf(h.clients, copy.tableId)}/fields/${copy.of(h.work.status)}`, { field: { type: 'singleSelect', options: { options: [...now, { id: own, name: 'Paused', color: 'blue' }] } } });
    const [row] = await h.rows(h.clients, copy.tableId);
    await h.change(h.clients, copy.tableId, row!.id, { [copy.of(h.work.status)]: own });
    await h.settled();
    expect(namesOf(h.work.status)).toEqual(['Open', 'Done', 'Waiting', 'Paused']);
    expect((await h.rows(h.work.base, h.work.tasks))[0]!.fields[h.work.status]).toMatchObject({ id: own });
    await inSource(h.work.status, { field: { type: 'singleSelect', options: { options: field(h.work.status).options.options.filter((one: { id: string }) => one.id !== own) } } });
    await h.settled();
    expect(namesOf(copy.of(h.work.status))).toEqual(['Open', 'Done', 'Waiting']);
    expect(namesOf(h.work.status)).toEqual(['Open', 'Done', 'Waiting']);
    expect(await h.column(h.clients, copy.tableId, copy.of(h.work.status))).toEqual([null]);
  });
  it('refuses another type and fewer options in the copy, even for a field that goes back', async () => {
    const at = `${h.tableOf(h.clients, copy.tableId)}/fields`;
    const [title, status] = [copy.of(h.work.name), copy.of(h.work.status)];
    const [first, ...others] = field(status).options.options;
    for (const [id, wanted] of [
      [title, { type: 'longText', options: { rich: false } }], [status, { type: 'text', options: {} }], [status, { type: 'singleSelect', options: { options: others } }],
      [status, { type: 'singleSelect', options: { options: [{ ...first, name: 'Another name' }, ...others] } }],
    ] as const) await refused(h.work.send('ada', 'PATCH', `${at}/${id}`, { field: wanted, acceptLoss: true }), 'notAllowed', /decides about the type and the options/);
  });
  it('never takes a new field along by itself, and leaves a deleted one as an ordinary one', async () => {
    const { work } = h;
    await h.field(work.base, work.tasks, { name: 'Confidential', type: 'text', options: {} });
    const notes = copy.of(work.notes);
    await work.must('ada', 'DELETE', `${h.tableOf(work.base, work.tasks)}/fields/${work.notes}`);
    await h.settled();
    expect(work.db.prepare("SELECT 1 FROM fields WHERE table_id = ? AND name = 'Confidential'").get(copy.tableId)).toBeUndefined();
    expect(await h.column(h.clients, copy.tableId, notes)).toEqual([12]);
    const [row] = await h.rows(h.clients, copy.tableId);
    await h.change(h.clients, copy.tableId, row!.id, { [notes]: 13 });
    expect((await h.log(copy.id)).map(({ kind }) => kind)).toContain('released');
  });
  it('adds and takes out fields later', async () => {
    const { work } = h;
    const at = `${h.syncsOf(h.clients)}/${copy.id}`;
    const more = await h.field(work.base, work.tasks, { name: 'Address', type: 'url', options: {} });
    const [row] = await h.rows(work.base, work.tasks);
    await work.change(row!.id, { [more]: 'https://example.com' });
    const hours = copy.of(work.hours);
    await work.must('ada', 'PATCH', at, { fields: [{ fieldId: work.name, goesBack: true }, { fieldId: more, goesBack: true }] });
    await h.settled();
    expect(JSON.stringify(await h.column(h.clients, copy.tableId, h.copyOf(copy).of(more)))).toContain('https://example.com');
    await work.change(row!.id, { [work.hours]: 99 });
    await h.settled();
    expect(await h.column(h.clients, copy.tableId, hours)).toEqual([1.5]);
  });
});

describe('what happens to the tables', () => {
  it('rests while its copy is in the trash, pauses when the source goes there, and goes on when it is back', async () => {
    const { work } = h;
    const at = `${h.syncsOf(h.clients)}/${copy.id}`;
    const title = copy.of(work.name);
    await work.must('ada', 'DELETE', h.tableOf(h.clients, copy.tableId));
    await work.add(work.tasks, { [work.name]: 'While away' });
    await h.settled();
    await work.must('ada', 'POST', `/bases/${h.clients}/trash/restore`, { id: copy.tableId });
    await h.settled();
    expect(await h.column(h.clients, copy.tableId, title)).toEqual(['Poster', 'While away']);
    await work.must('ada', 'DELETE', h.tableOf(work.base, work.tasks));
    await h.settled();
    expect(await h.view(copy.id)).toMatchObject({ state: 'paused', reason: 'sourceGone', source: null });
    expect(await h.column(h.clients, copy.tableId, title)).toEqual(['Poster', 'While away']);
    await work.must('ada', 'POST', `/bases/${work.base}/trash/restore`, { id: work.tasks });
    await work.add(work.tasks, { [work.name]: 'Third' });
    await work.must('ada', 'POST', `${at}/resume`);
    await h.settled();
    expect(await h.column(h.clients, copy.tableId, title)).toEqual(['Poster', 'While away', 'Third']);
  });
  it('pauses when a field of the conditions is gone, instead of emptying the copy', async () => {
    const { work } = h;
    const own = await h.sync([work.name], { conditions: { match: 'all', items: [{ fieldId: work.hours, operator: 'isNotEmpty' }] } });
    expect(await h.rows(h.clients, own.tableId)).toHaveLength(1);
    await work.must('ada', 'DELETE', `${h.tableOf(work.base, work.tasks)}/fields/${work.hours}`);
    await h.settled();
    expect(await h.view(own.id)).toMatchObject({ state: 'paused', reason: 'conditions' });
    expect(await h.rows(h.clients, own.tableId)).toHaveLength(1);
  });
  it('makes chains, each link with its own keeper and limits', async () => {
    const { work } = h;
    const third = (await work.must('ada', 'POST', `/workspaces/${work.workspaceId}/bases`, { name: 'Third', timeZone: 'UTC' })).id;
    const first = await h.sync([work.name], { back: [work.name], mayDelete: true });
    const title = first.of(work.name);
    const second = await h.sync([title], { from: first.tableId, into: third, back: [title], mayDelete: true });
    const row = (await h.rows(third, second.tableId))[0]!;
    await h.change(third, second.tableId, row.id, { [second.of(title)]: 'From the far end' });
    await h.settled();
    expect(await h.column(work.base, work.tasks, work.name)).toContain('From the far end');
    // Nothing new can be made through a copy that takes nothing new itself.
    const refusal = await work.send('ada', 'POST', `/bases/${third}/syncs`, { sourceTableId: first.tableId, fields: [{ fieldId: title }], mayCreate: true });
    expect(refusal.code).toBe('notAllowed');
    await h.trash(third, second.tableId, [row.id]);
    await h.settled();
    expect(await h.column(work.base, work.tasks, work.name)).not.toContain('From the far end');
  });
  it('is gone with its copy for good, and pauses when the base of the source is deleted for good', async () => {
    const { work } = h;
    const own = await h.sync([work.name]);
    await work.must('ada', 'DELETE', `/bases/${work.base}`);
    await h.settled();
    expect(await h.view(own.id)).toMatchObject({ state: 'paused', reason: 'sourceGone' });
    await purgeTrash(work.db, work.clock.ms + 60_000, 0);
    expect(await h.view(own.id)).toMatchObject({ reason: 'sourceGone', source: null });
    await work.must('ada', 'DELETE', `${h.syncsOf(h.clients)}/${own.id}`);
    const [row] = await h.rows(h.clients, own.tableId);
    await h.change(h.clients, own.tableId, row!.id, { [h.work.db.prepare('SELECT primary_field_id AS id FROM tables WHERE id = ?').get(own.tableId)?.['id'] as string]: 'Ordinary now' });
    await work.must('ada', 'DELETE', h.tableOf(h.clients, copy.tableId));
    await purgeTrash(work.db, work.clock.ms + 60_000, 0);
    expect(work.db.prepare('SELECT 1 FROM syncs WHERE id = ?').get(copy.id)).toBeUndefined();
  });
});
