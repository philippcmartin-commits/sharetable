import { beforeEach, describe, expect, it } from 'vitest';
import { fieldsInPage, newId, pageConfigSchema } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { placesUsing } from '../../src/data/extensions/uses.ts';
import { refused } from '../automationApi/office.ts';
import { source, when } from '../pages/studio.ts';
import { filesWith, TASKS, workshop } from './workshop.ts';
import type { Workshop } from './workshop.ts';

let w: Workshop;
let extension: Id<'extension'>;
beforeEach(async () => {
  w = await workshop();
  extension = await w.extension();
});
/** Titles of tasks with more than one hour, the longest first. */
const longOnes = () => ({ key: 'tasks', fields: { title: [w.name] }, source: source(w.tasks, [w.name, { fieldId: w.hours, shown: false }, { fieldId: w.notes, shown: false }], { filter: when(w.hours, 'gt', 1), sort: [{ fieldId: w.notes, direction: 'desc' }] }) });

describe('an extension in a base', () => {
  it('stands beside the tables for everybody in the base, in an order that can be changed', async () => {
    await w.person('vera', 'viewer');
    const [first, second] = [await w.place(w.use(extension), 'First'), await w.place(w.use(null, []), 'Second')];
    const listed = async (who: string) => (await w.must(who, 'GET', w.inBase)).extensions;
    expect(await listed('vera')).toEqual([{ id: first, name: 'First', version: 1, revision: '1' }, { id: second, name: 'Second', version: null, revision: '1' }]);
    await w.must('ada', 'PATCH', `${w.places}/${second}`, { before: first });
    expect((await listed('ada')).map((one: { id: string }) => one.id)).toEqual([second, first]);
    await refused(w.send('ada', 'PATCH', `${w.places}/${second}`, { before: newId('extensionPlace') }), 'notFound');
    await refused(w.send('vera', 'PATCH', `${w.places}/${second}`, { name: 'Mine' }), 'notAllowed');
    expect((await w.must('vera', 'GET', `${w.places}/${first}/code`)).code).toMatch(/^sharetableStart\(.*=> null/s);
  });
  it('needs readable tables and fields to be placed, and a published version', async () => {
    await w.person('cleo', 'creator');
    await w.fieldRule('cleo', w.notes, 'hidden');
    const place = (use: object) => w.send('cleo', 'POST', w.places, { name: 'x', use });
    await refused(place(w.use(extension, [w.wants({}, { title: [w.notes] })])), 'invalidValue');
    await refused(place(w.use(extension, undefined, { version: 2 })), 'invalidValue', /not published here/);
    await refused(place(w.use(newId('extension'))), 'invalidValue', /not published here/);
    await refused(place(w.use(extension, [w.wants({ detailPageId: newId('page') })])), 'invalidRequest');
    expect((await place(w.use(extension))).status).toBe(200);
  });
  it('tells a reader only of tables and fields that they see', async () => {
    const id = await w.place(w.use(extension, [longOnes(), { key: 'diary', source: source(w.log, [w.entry]), fields: { entry: [w.entry] } }]));
    await w.person('vera', 'viewer');
    await w.fieldRule('vera', w.notes, 'hidden');
    await w.must('ada', 'PUT', `${w.inBase}/access`, { principal: { type: 'user', id: w.people.get('vera') }, scope: { level: 'table', id: w.log }, role: 'none' });
    await w.signIn('vera');
    const seen = await w.look(id, 'vera');
    expect(seen.use.sources).toMatchObject([{ key: 'tasks', source: { filter: when(w.hours, 'gt', 1), sort: [], fields: [{ fieldId: w.name }, { fieldId: w.hours }] } }]);
    expect(JSON.stringify(seen)).not.toMatch(new RegExp(`${w.notes}|${w.log}|${w.entry}|diary|building`));
    expect(seen.problems).toHaveLength(1);
    expect(await w.look(id)).toMatchObject({ building: { revision: '1' }, extension: { version: 1, newest: 1 }, use: { sources: [{ key: 'tasks' }, { key: 'diary' }] } });
    await refused(w.send('guest', 'GET', `${w.places}/${id}`), 'notFound');
    await refused(w.send('guest', 'GET', `${w.places}/${id}/code`), 'notFound');
  });
  it('gives a reader what was chosen for the place and what they may do themselves, never only one of both', async () => {
    const chosen = (editable: boolean, all: boolean) => w.use(extension, [w.wants({ allowCreate: all, allowDelete: all, allowComments: all, fields: [{ fieldId: w.name, editable, shown: true, linkChoices: null }, { fieldId: w.hours, editable: false, shown: false, linkChoices: null }] })]);
    const [little, much] = [await w.place(chosen(false, false), 'Little'), await w.place(chosen(true, true), 'Much')];
    await w.person('edda', 'editor');
    await w.person('vera', 'viewer');
    const nothing = { allowCreate: false, allowDelete: false, allowComments: false, fields: [{ fieldId: w.name, editable: false, shown: true }, { fieldId: w.hours, editable: false, shown: false }] };
    for (const [who, id] of [['edda', little], ['vera', little], ['vera', much]] as const) expect((await w.look(id, who)).use.sources, `${who} ${id === much}`).toMatchObject([{ source: nothing }]);
    expect((await w.look(much, 'edda')).use.sources).toMatchObject([{ source: { allowCreate: true, allowDelete: true, allowComments: true, fields: [{ editable: true, shown: true }, { editable: false, shown: false }] } }]);
  });
  it('closes to a reader what has a condition that they cannot see, because the app has to hold the extension to it', async () => {
    const link = await w.link(w.tasks, w.log, 'Entries');
    const choices = when(w.entry, 'contains', 'x');
    const linked = { key: 'links', fields: { entries: [link] }, source: source(w.tasks, [{ fieldId: link, editable: true, linkChoices: choices }]) };
    const id = await w.place(w.use(extension, [longOnes(), linked]));
    await w.person('edda', 'editor');
    expect((await w.look(id, 'edda')).use.sources).toMatchObject([{ key: 'tasks' }, { source: { fields: [{ editable: true, linkChoices: choices }] } }]);
    await w.fieldRule('edda', w.hours, 'hidden');
    await w.fieldRule('edda', w.entry, 'hidden');
    const seen = await w.look(id, 'edda');
    expect(seen.use.sources).toMatchObject([{ key: 'links', source: { fields: [{ fieldId: link, editable: false, linkChoices: null }] } }]);
    expect(seen.problems).toHaveLength(1);
    expect(JSON.stringify(seen)).not.toMatch(new RegExp(`${w.hours}|${w.entry}`));
  });
  it('is changed with the revision that was seen, and says what a newer version lacks', async () => {
    const id = await w.place(w.use(extension));
    await w.must('ada', 'PATCH', `${w.places}/${id}`, { name: 'Wall', ifRevision: '1' });
    await refused(w.send('ada', 'PATCH', `${w.places}/${id}`, { name: 'Late', ifRevision: '1' }), 'conflict');
    await w.release(extension, filesWith({ tables: [TASKS, { key: 'log', label: 'Diary', fields: [] }] }));
    expect(await w.look(id)).toMatchObject({ name: 'Wall', extension: { version: 1, newest: 2 }, problems: [] });
    const now = await w.must('ada', 'PATCH', `${w.places}/${id}`, { use: w.use(extension, undefined, { version: 2 }) });
    expect(now).toMatchObject({ extension: { version: 2 }, problems: [{ path: ['sources'], message: expect.stringMatching(/Diary/) }] });
  });
  it('goes to the trash of the base and comes back for who may build there', async () => {
    const id = await w.place(w.use(extension));
    await w.person('cleo', 'creator');
    await w.person('edda', 'editor');
    await w.must('cleo', 'DELETE', `${w.places}/${id}`);
    await refused(w.send('ada', 'GET', `${w.places}/${id}/code`), 'notFound');
    const trash = async (who: string) => (await w.must(who, 'GET', `${w.inBase}/trash`)).items;
    expect(await trash('cleo')).toMatchObject([{ id, kind: 'extensionPlace', name: 'Board', tableId: null }]);
    expect(await trash('edda')).toEqual([]);
    await refused(w.send('edda', 'POST', `${w.inBase}/trash/restore`, { id }), 'notFound');
    await w.must('cleo', 'POST', `${w.inBase}/trash/restore`, { id });
    expect(await w.look(id)).toMatchObject({ name: 'Board' });
  });
  it('is unknown at the address of another base', async () => {
    const id = await w.place(w.use(extension));
    const { baseId } = await w.elsewhere();
    for (const [method, end, body] of [['GET', ''], ['GET', '/code'], ['PATCH', '', { name: 'x' }], ['DELETE', '']] as [string, string, unknown?][]) {
      await refused(w.send('ada', method, `/bases/${baseId}/extension-places/${id}${end}`, body), 'notFound');
    }
  });
});

describe('what uses a table or a field', () => {
  it('names the places, their extension and how they use it', async () => {
    const id = await w.place(w.use(extension, [longOnes()]), 'Wall');
    const inTrash = await w.place(w.use(extension, [longOnes()]));
    await w.must('ada', 'DELETE', `${w.places}/${inTrash}`);
    const found = (what: string) => placesUsing(w.db, w.base as Id<'base'>, what as Id<'field'>);
    const wall = (...kinds: string[]) => [{ id, name: 'Wall', extension: { id: extension, name: 'Board' }, kinds }];
    expect(found(w.tasks)).toEqual(wall('table'));
    expect(found(w.name)).toEqual(wall('field'));
    expect(found(w.hours)).toEqual(wall('condition'));
    expect(found(w.notes)).toEqual(wall('sort'));
    expect([found(w.status), found(w.log)]).toEqual([[], []]);
    const { baseId } = await w.elsewhere();
    expect(placesUsing(w.db, baseId as Id<'base'>, w.tasks)).toEqual([]);
    await w.must('ada', 'DELETE', w.extensionAt(extension));
    expect(found(w.name)).toMatchObject([{ id, extension: null }]);
  });
  it('finds the fields of a page with an extension like those of every page', () => {
    const [used] = fieldsInPage(pageConfigSchema.parse(w.extensionPage(extension, [longOnes()])));
    expect(used).toMatchObject({ tableId: w.tasks, fields: new Set([w.name, w.hours, w.notes]) });
  });
  it('is said before it is deleted, with a name only for people of the base', async () => {
    await w.place(w.use(extension, [longOnes()]), 'Wall');
    const warned = async (who: string, id: string): Promise<string> => (await w.must(who, 'GET', `${w.inBase}/uses?id=${id}`)).warnings.join();
    for (const id of [w.tasks, w.name, w.hours]) expect(await warned('ada', id)).toMatch(/An extension in this base uses this: “Wall”/);
    expect(await warned('ada', w.status)).toBe('');
    await w.person('tom', null);
    await w.role('tom', 'table', w.tasks, 'creator');
    expect(await warned('tom', w.tasks)).toMatch(/^An extension in this base uses this\. /);
    expect(await warned('tom', w.hours)).toBe('Something that you can’t see uses this, or may use it.');
  });
});
