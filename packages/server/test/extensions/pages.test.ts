import { beforeEach, describe, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { refused } from '../automationApi/office.ts';
import { source, when } from '../pages/studio.ts';
import { COLOUR, filesWith, TASKS, workshop } from './workshop.ts';
import type { Workshop } from './workshop.ts';

let w: Workshop;
let extension: Id<'extension'>;
beforeEach(async () => {
  w = await workshop();
  extension = await w.extension();
});
const code = (page: string, who = 'guest', draft = false) => w.send(who, 'GET', `${w.inPortal}/pages/${page}/code${draft ? '?draft=1' : ''}`);
const rows = (who: string, tableId: string, door: string) => w.send(who, 'POST', `${w.records(tableId)}/query?${door}`, {});

describe('a page with an extension', () => {
  it('gives a reader the code, the tables by their place, and nothing about anything else', async () => {
    await w.add(w.tasks, { [w.name]: 'Roof', [w.notes]: 'private', [w.hours]: 3 });
    const page = await w.page(w.extensionPage(extension, [{ ...w.wants(), source: source(w.tasks, [w.name, { fieldId: w.hours, shown: false }], { filter: when(w.hours, 'gt', 1) }) }]));
    const view = await w.read(page);
    expect(view).toMatchObject({ extension: { name: 'Board', version: 1 }, problems: [], parts: [{ item: 0, table: { id: w.tasks } }], config: { type: 'extension', extensionId: extension, sources: [{ key: 'tasks', fields: { title: [w.name] } }] } });
    expect(view.extension).toEqual({ name: 'Board', version: 1 });
    const { body } = await code(page);
    expect(body).toEqual({ name: 'Board', version: 1, code: expect.stringMatching(/^sharetableStart\(.*=> null/s), css: expect.any(String), manifest: expect.objectContaining({ name: 'Board', description: '' }) });
    expect(JSON.stringify([view, body])).not.toMatch(/\b(Notes|Log|Ada|private|For builders)\b/);
    expect(JSON.stringify(view)).not.toMatch(/\bTasks\b/);
    const { body: found } = await rows('guest', w.tasks, `page=${page}&item=0`);
    expect(found.records.map((one: { fields: object }) => one.fields)).toEqual([{ [w.name]: 'Roof' }]);
  });
  it('keeps every table to its own settings, whichever place the request names', async () => {
    const both = { tables: [TASKS, { ...TASKS, key: 'done' }, { key: 'log', label: 'Log', fields: [{ key: 'entry', label: 'Entry', types: ['text'] }] }] };
    await w.release(extension, filesWith(both));
    const id = await w.add(w.tasks, { [w.name]: 'Roof', [w.notes]: 'private' });
    const page = await w.page(w.extensionPage(extension, [
      { key: 'tasks', source: source(w.tasks, [{ fieldId: w.name, editable: true }]), fields: { title: [w.name] } }, { key: 'done', source: source(w.tasks, [w.notes, { fieldId: w.name, shown: false }], { filter: when(w.name, 'is', 'Nothing') }), fields: { title: [w.notes] } },
      { key: 'log', source: source(w.log, [w.entry]), fields: { entry: [w.entry] } }], { version: 2 }));
    await w.role('guest', 'interface', w.portal, 'editor');
    const change = (item: number, tableId: string, fields: object) => w.send('guest', 'PATCH', `${w.records(tableId)}?page=${page}&item=${item}`, { records: [{ id, fields }] });
    expect((await change(0, w.tasks, { [w.name]: 'House' })).status).toBe(200);
    expect((await change(1, w.tasks, { [w.name]: 'Barn' })).status).toBeGreaterThanOrEqual(400);
    expect((await rows('guest', w.tasks, `page=${page}&item=1`)).body.records).toEqual([]);
    await refused(rows('guest', w.tasks, `page=${page}&item=2`), 'notFound');
    await refused(rows('guest', w.log, `page=${page}&item=0`), 'notFound');
    await refused(rows('guest', w.log, `page=${page}&item=3`), 'notFound');
    expect(await w.column(w.tasks, w.name)).toEqual(['House']);
  });
  it('shows a draft and its code only to those who build it', async () => {
    const { id } = await w.draft(w.extensionPage(extension));
    await refused(code(id), 'notFound');
    await refused(code(id, 'guest', true), 'notAllowed');
    expect((await code(id, 'ada', true)).body.version).toBe(1);
    await w.release(extension, filesWith({ tables: [TASKS] }, 'const second = 2;'));
    await w.publish(await w.readDraft(id));
    await w.save(id, w.extensionPage(extension, undefined, { version: 2 }));
    expect((await code(id)).body.version).toBe(1);
    expect((await code(id, 'ada', true)).body.version).toBe(2);
  });
  it('cannot be saved with a version or an extension that is not published here', async () => {
    const { id } = await w.must('ada', 'POST', w.written, { name: 'Only a draft' });
    const other = await w.elsewhere();
    const file = await w.must('ada', 'GET', `${w.written}/${extension}/file`);
    const foreign = await w.must('ada', 'POST', `/workspaces/${other.workspaceId}/extensions/file`, file);
    await w.must('ada', 'POST', `/workspaces/${other.workspaceId}/extensions/${foreign.id}/publish`, { ifRevision: foreign.revision });
    for (const config of [w.extensionPage(extension, undefined, { version: 2 }), w.extensionPage(id, undefined, { version: 'newest' }), w.extensionPage(foreign.id), w.extensionPage(foreign.id, undefined, { version: 'newest' })]) {
      await refused(w.send('ada', 'POST', `${w.inPortal}/pages`, { name: 'x', draft: config }), 'invalidValue', /not published here/);
    }
    // Written past every check, it still opens nothing.
    const page = await w.page(w.extensionPage(extension));
    w.db.prepare("UPDATE pages SET published = json_set(published, '$.extensionId', ?), draft = json_set(draft, '$.extensionId', ?)").run(foreign.id, foreign.id);
    expect(await w.read(page)).toMatchObject({ extension: null, problems: [{ path: [] }] });
    await refused(code(page), 'notFound');
  });
  it('refuses a field that stands for nothing, and a key that is there twice', async () => {
    const shown = { ...w.wants(), source: source(w.tasks, [w.name, w.notes]) };
    await refused(w.send('ada', 'POST', `${w.inPortal}/pages`, { name: 'x', draft: w.extensionPage(extension, [shown]) }), 'invalidRequest', /no use for it/);
    await refused(w.send('ada', 'POST', `${w.inPortal}/pages`, { name: 'x', draft: w.extensionPage(extension, [w.wants(), w.wants()]) }), 'invalidRequest', /twice/);
    const hidden = { ...w.wants(), source: source(w.tasks, [{ fieldId: w.name, shown: false }]) };
    await refused(w.send('ada', 'POST', `${w.inPortal}/pages`, { name: 'x', draft: w.extensionPage(extension, [hidden]) }), 'invalidRequest');
  });
  it('is published only by somebody who sees all of what it hands out', async () => {
    await w.person('cleo', 'creator');
    const made = await w.draft(w.extensionPage(extension), 'cleo');
    await w.recordRule('cleo', w.tasks, when(w.hours, 'gt', 5));
    await refused(w.publish(made, 'cleo'), 'notAllowed', /Tasks/);
    expect(await w.readDraft(made.id, 'cleo')).toMatchObject({ isPublished: false, publishRefusal: expect.stringMatching(/Tasks/) });
    await w.fieldRule('cleo', w.notes, 'hidden');
    await refused(w.send('cleo', 'POST', `${w.inPortal}/pages`, { name: 'x', draft: w.extensionPage(extension, [w.wants({}, { title: [w.notes] })]) }), 'invalidValue');
    expect((await w.publish(made)).status).toBe(200);
  });
  it('says what is missing when a new version needs more, and hands it nothing meanwhile', async () => {
    const page = await w.page(w.extensionPage(extension, undefined, { version: 'newest' }));
    const more = { tables: [{ ...TASKS, may: ['update', 'create'], fields: [...TASKS.fields, { key: 'note', label: 'Note', types: ['text'] }] }, { key: 'log', label: 'Diary', fields: [] }], settings: [COLOUR] };
    await w.release(extension, filesWith(more));
    const draft = await w.readDraft(page);
    expect(draft).toMatchObject({ extension: { version: 2, newest: 2 }, problems: [{ path: ['sources', 0, 'fields', 'note'], message: expect.stringMatching(/Note/) }, { path: ['sources'], message: expect.stringMatching(/Diary/) }] });
    expect(draft.hints.map(({ message }) => message).join()).toMatch(/Effort.*change records.*create records/);
    const view = await w.read(page);
    expect(view.problems).toHaveLength(1);
    expect(JSON.stringify(view)).not.toMatch(/Diary|Note/);
    expect(view.parts).toHaveLength(1);
    expect(view.parts[0]?.table.fields.map(({ id }) => id)).toEqual([w.name]);
    await refused(rows('guest', w.log, `page=${page}`), 'notFound');
    await refused(w.publish(draft), 'invalidValue');
    expect((await code(page)).body.version).toBe(2);
  });
  it('stays with its version until somebody chooses another', async () => {
    const page = await w.page(w.extensionPage(extension));
    await w.release(extension, filesWith({ tables: [TASKS] }));
    expect((await code(page)).body.version).toBe(1);
    expect(await w.readDraft(page)).toMatchObject({ extension: { version: 1, newest: 2 }, problems: [] });
  });
  it.each([
    ['another type', { title: ['hours'] }, {}, /another type/], ['several where one is asked', { title: ['name', 'notes'] }, {}, /one field only/], ['nothing', { effort: ['hours'] }, {}, /needs a field for “Title”/],
    ['a setting that is none of the choices', { title: ['name'] }, { settings: { colour: 'green' } }, /does not fit/],
  ] as const)('does not go out with %s', async (_what, chosen, more, words) => {
    const fields = Object.fromEntries(Object.entries(chosen).map(([key, names]) => [key, (names as readonly ('name' | 'notes' | 'hours')[]).map((name) => w[name])]));
    const made = await w.draft(w.extensionPage(extension, [w.wants({}, fields)], more));
    await refused(w.publish(made), 'invalidValue', words);
  });
  it('leaves out a field that was deleted, and says so', async () => {
    const page = await w.page(w.extensionPage(extension, [w.wants({}, { title: [w.name], effort: [w.hours] })]));
    await w.remove(w.tasks, w.hours);
    const view = await w.read(page);
    expect(view.config).toMatchObject({ sources: [{ fields: { title: [w.name] } }] });
    expect(JSON.stringify(view)).not.toContain(w.hours);
    expect(view.problems).toHaveLength(1);
    expect((await w.readDraft(page)).problems.length).toBeGreaterThan(0);
  });
  it('leaves out for a reader what a rule hides from them', async () => {
    const page = await w.page(w.extensionPage(extension, [w.wants({}, { title: [w.name], effort: [w.hours] })]));
    await w.fieldRule('guest', w.hours, 'hidden');
    await w.signIn('guest');
    expect((await w.read(page)).config).toMatchObject({ sources: [{ key: 'tasks', fields: { title: [w.name] }, source: { fields: [{ fieldId: w.name }] } }] });
    expect(JSON.stringify(await w.read(page))).not.toContain(w.hours);
  });
});
