import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@toastable/shared';
import { list, source, when } from '../pages/studio.ts';
import { helpers } from './board.ts';
import type { Helpers } from './board.ts';
import { HIDDEN } from './shop.ts';

/** What somebody without an account can do with a link that may change something, and what they never can. */
let s: Helpers;
let secret: string;
beforeAll(async () => { s = await helpers(); ({ secret } = await s.linkFor()); }, 60_000);
const plain = ({ status, body }: { status: number; body: any }) => ({ status, ...body.error, requestId: '' });

describe('with a link that may change, a stranger', () => {
  it('is told what can be changed, and nothing else about the page than somebody who only looks', async () => {
    const page = await s.look(secret, s.boardPage);
    const [{ table }] = page.body.parts;
    expect([...table.permissions].sort()).toEqual(['record.create', 'record.delete', 'record.read', 'record.update']);
    const access = Object.fromEntries(table.fields.map((field: { id: string; access: string }) => [field.id, field.access]));
    expect(access).toEqual({ [s.name]: 'editable', [s.stage]: 'editable', [s.isOpen]: 'editable', [s.site]: 'editable', [s.assignee]: 'readOnly', [s.files]: 'readOnly', [s.hours]: 'readOnly', [s.total]: 'readOnly' });
    expect(page.body.config.source).toMatchObject({ filter: null, allowCreate: true, allowDelete: true, allowComments: false });
    // Whoever may choose has to see every choice.
    expect(table.fields.find(({ id }: { id: string }) => id === s.stage).options.options).toHaveLength(3);
    for (const word of ['Tasks', '7770777', s.base, s.portal, s.price, s.notes, s.owner, s.tower, s.go]) expect(page.text, word).not.toContain(word);
  });
  it('changes a cell, gets the record back as the page shows it, and nothing beside it changes', async () => {
    const before = await s.cells(s.roof);
    const answer = await s.write(secret, s.roof, { [s.name]: 'Roof, first half', [s.stage]: s.options['Building'] });
    expect(answer.status).toBe(200);
    expect(answer.body.record).toMatchObject({ id: s.roof, number: 0, revision: 0, createdAt: '', version: expect.stringMatching(/^[\w-]{48}$/), fields: { [s.name]: 'Roof, first half', [s.total]: 42 } });
    expect(answer.text).not.toContain(HIDDEN);
    const after = await s.cells(s.roof);
    expect(after).toMatchObject({ [s.name]: 'Roof, first half', [s.stage]: { name: 'Building' }, [s.notes]: before[s.notes], [s.price]: 21 });
    await s.write(secret, s.roof, { [s.name]: 'Roof' });
  });
  it('makes a record that lands where the page shows it, and moves one into the trash', async () => {
    const made = await s.create(secret, { [s.name]: 'Gate' });
    expect(made.body.record.fields).toMatchObject({ [s.name]: 'Gate', [s.isOpen]: true });
    expect((await s.cells(made.body.record.id))[s.isOpen]).toBe(true);
    expect((await s.drop(secret, made.body.record.id)).status).toBe(200);
    expect((await s.record(secret, made.body.record.id, s.onPage)).code).toBe('notFound');
    expect(s.db.prepare('SELECT deleted_at FROM records WHERE id = ?').get(made.body.record.id)?.['deleted_at']).not.toBeNull();
    // Not where nobody could see it afterwards.
    const before = s.count();
    expect((await s.create(secret, { [s.name]: 'Nowhere', [s.isOpen]: false })).body.error).toMatchObject({ code: 'notAllowed', message: 'You could not see this record after creating it' });
    expect(s.count()).toBe(before);
  });
  it('is told when a change took the record off the page', async () => {
    const { body: { record: { id } } } = await s.create(secret, { [s.name]: 'Soon done' });
    expect((await s.write(secret, id, { [s.isOpen]: false })).body).toMatchObject({ record: null });
    expect((await s.write(secret, id, { [s.isOpen]: true }, { version: 'x' })).code).toBe('notFound');
  });
  it('can’t write into people, files, results or what the page keeps for reading, whatever the page says', async () => {
    const ada = await s.must('ada', 'GET', '/session').then(({ user }) => user.id);
    for (const [field, value] of [[s.assignee, ada], [s.files, []], [s.files, [s.plan]], [s.hours, 3], [s.total, 7]] as const) {
      expect([field, (await s.write(secret, s.roof, { [field]: value })).body.error]).toMatchObject([field, { code: 'notAllowed', message: 'You can read this field but not change it' }]);
      expect((await s.create(secret, { [field]: value })).code).toBe('notAllowed');
    }
  });
  it('gets the same answer for a button and for a field that the page doesn’t show as for one that never was', async () => {
    const strange = async (id: string) => JSON.stringify([plain(await s.write(secret, s.roof, { [id]: 'x' })), plain(await s.create(secret, { [id]: 'x' }))]).replaceAll(id, '');
    const none = await strange(newId('field'));
    expect(none).toContain('This field does not exist');
    for (const id of [s.notes, s.price, s.owner, s.budget, s.client, s.secretFiles, s.go]) expect(await strange(id)).toBe(none);
  });
  it('can’t reach a record that the page doesn’t show, nor find out that there is one', async () => {
    const version = await s.versionOf(secret, s.roof);
    const strange = async (id: string) => [plain(await s.write(secret, id, { [s.name]: 'x' }, { version })), plain(await s.drop(secret, id))];
    const none = await strange(newId('record'));
    expect(none).toMatchObject([{ status: 404, message: 'This record does not exist' }, { status: 404, message: 'This record does not exist' }]);
    const gone = await s.add(s.tasks, { [s.name]: 'Gone', [s.isOpen]: true });
    await s.must('ada', 'POST', `${s.inBase}/tables/${s.tasks}/records/delete`, { ids: [gone] });
    for (const id of [s.other, s.harbour, gone]) expect(await strange(id)).toEqual(none);
    expect((await s.cells(s.other))[s.name]).toBe(`${HIDDEN} job`);
  });
  it('can’t reach another table, page or part', async () => {
    const beside = await s.page(s.board(), 'Beside');
    const noTable = plain(await s.write(secret, s.roof, { [s.name]: 'x' }, { version: 'x', tableId: newId('table') }));
    for (const more of [{ tableId: s.clients }, { tableId: s.log }, { item: 0 }, { pageId: beside }, { pageId: newId('page') }]) {
      expect(plain(await s.write(secret, s.roof, { [s.name]: 'x' }, { version: 'x', ...more }))).toEqual(noTable);
      expect(plain(await s.create(secret, { [s.name]: 'x' }, more))).toEqual(noTable);
      expect(plain(await s.drop(secret, s.roof, more))).toEqual(noTable);
    }
    expect(plain(await s.choices(secret, 'ha', { pageId: beside }))).toEqual(noTable);
  });
  it('makes no new option and no record in another table, and finds none by its name', async () => {
    const text = (fields: object) => s.write(secret, s.roof, fields, { convertText: true });
    expect((await text({ [s.stage]: 'Building' })).body).toMatchObject({ record: { fields: { [s.stage]: { name: 'Building' } } } });
    expect((await text({ [s.stage]: 'Brand new' })).body.error).toMatchObject({ code: 'invalidValue', message: 'This option does not exist' });
    const [there, never] = [await text({ [s.site]: `${HIDDEN} Tower` }), await text({ [s.site]: 'Nobody at all' })];
    expect(plain(there)).toEqual(plain(never));
    expect((await text({ [s.site]: 'Harvest' })).status).toBe(422);
    expect(s.db.prepare('SELECT count(*) AS n FROM records WHERE table_id = ?').get(s.clients)).toEqual({ n: 3 });
  });
  it('sends one record at a time, with a version and of a limited size', async () => {
    const version = await s.versionOf(secret, s.roof);
    const body = { secret, ...s.onPage, recordId: s.roof, fields: { [s.name]: 'x' } };
    for (const wrong of [body, { ...body, version, records: [] }, { ...body, version, fields: {} }, { ...body, version, recordId: [s.roof, s.door] }]) expect((await s.post('/view/change', wrong)).code).toBe('invalidRequest');
    expect((await s.write(secret, s.roof, { [s.name]: 'x'.repeat(20_001) })).body.error).toMatchObject({ code: 'invalidValue', message: 'At most 20000 characters' });
    expect((await s.write(secret, s.roof, { [s.site]: Array.from({ length: 101 }, () => newId('record')) })).body.error).toMatchObject({ code: 'invalidValue', message: 'At most 100 entries' });
    expect((await s.write(secret, s.roof, { [s.name]: 'x'.repeat(66_000) })).status).toBe(413);
  });
  it('can store what looks like a script or a trap only as text', async () => {
    const trap = '<img src=x onerror=alert(1)><script>alert(1)</script>[a](javascript:alert(1))';
    expect((await s.write(secret, s.roof, { [s.name]: trap })).body.record.fields[s.name]).toBe(trap);
    const page = await s.must('ada', 'GET', `${s.inBase}/tables/${s.tasks}/records/${s.roof}`);
    expect(page.fields[s.name]).toBe(trap);
    await s.write(secret, s.roof, { [s.name]: 'Roof' });
  });
});

describe('links between tables', () => {
  it('take only records that the page offers, found from two letters on, at most 20', async () => {
    expect((await s.choices(secret, 'ha')).body).toEqual({ choices: [{ id: s.harbour, name: 'Harbour' }, { id: s.harvest, name: 'Harvest' }], more: false });
    for (const word of [HIDDEN, 'Tower', '777']) expect((await s.choices(secret, word)).body.choices).toEqual([]);
    expect((await s.choices(secret, 'h')).code).toBe('invalidRequest');
    expect((await s.choices(secret, 'ha', { fieldId: s.owner })).code).toBe('notFound');
    expect((await s.choices(secret, 'ha', { fieldId: s.name })).code).toBe('notAllowed');
    const missing = plain(await s.write(secret, s.roof, { [s.site]: [newId('record')] }));
    expect(missing).toMatchObject({ status: 404, message: 'A linked record does not exist' });
    for (const id of [s.tower, s.other]) expect(plain(await s.write(secret, s.roof, { [s.site]: [id] }))).toEqual(missing);
    expect((await s.write(secret, s.roof, { [s.site]: [s.harbour, s.harvest] })).body.record.fields[s.site]).toHaveLength(2);
    await s.write(secret, s.roof, { [s.site]: [s.harbour] });
  });
  it('keep what is hidden in a cell and say nothing about it', async () => {
    await s.change(s.door, { [s.site]: [s.harbour, s.tower] });
    await s.must('ada', 'PUT', `${s.inBase}/record-rules`, { principal: { type: 'everyone' }, tableId: s.clients, records: s.offered });
    const [link] = [await s.linkFor()];
    expect((await s.record(link.secret, s.door, s.onPage)).body.fields[s.site]).toEqual([{ id: s.harbour, name: 'Harbour' }]);
    const emptied = await s.write(link.secret, s.door, { [s.site]: [] });
    expect(emptied.body.record.fields[s.site]).toBeNull();
    expect(emptied.text).not.toContain(s.tower);
    expect((await s.cells(s.door))[s.site]).toMatchObject([{ id: s.tower }]);
    await s.dropRules();
  });
  it('never tell that a record is taken elsewhere, and take it away from nobody', async () => {
    const lock = await s.field(s.tasks, 'Lock', 'link', { tableId: s.clients });
    const { reverseFieldId } = JSON.parse(String(s.db.prepare('SELECT options FROM fields WHERE id = ?').get(lock)?.['options']));
    await s.must('ada', 'PATCH', `${s.inBase}/tables/${s.clients}/fields/${reverseFieldId}`, { acceptLoss: true, field: { type: 'link', options: { tableId: s.tasks, single: true } } });
    await s.change(s.other, { [lock]: [s.harvest] });
    const page = await s.page(list(source(s.tasks, [s.written(s.name), s.isOpen, s.written(lock, { linkChoices: s.offered })], { filter: when(s.isOpen, 'is', true) })), 'Locks');
    const link = await s.linkFor({ mayChange: true }, [page]);
    const at = { pageId: page };
    expect((await s.choices(link.secret, 'ha', { ...at, fieldId: lock })).body.choices.map(({ name }: { name: string }) => name)).toEqual(['Harbour']);
    const missing = plain(await s.write(link.secret, s.roof, { [lock]: [newId('record')] }, at));
    expect(plain(await s.write(link.secret, s.roof, { [lock]: [s.harvest] }, at))).toEqual(missing);
    expect((await s.cells(s.other))[lock]).toMatchObject([{ id: s.harvest }]);
    expect((await s.write(link.secret, s.roof, { [lock]: [s.harbour] }, at)).status).toBe(200);
  });
  it('that take one record only stay closed where a rule hides records behind them, because "taken" would tell', async () => {
    const one = await s.field(s.tasks, 'Main site', 'link', { tableId: s.clients, single: true });
    const page = await s.page(list(source(s.tasks, [s.written(s.name), s.isOpen, s.written(one, { linkChoices: s.offered })], { filter: when(s.isOpen, 'is', true) })), 'Sites');
    const at = { pageId: page };
    const open = await s.linkFor({ mayChange: true }, [page]);
    expect((await s.write(open.secret, s.roof, { [one]: [s.harbour] }, at)).status).toBe(200);
    await s.must('ada', 'PUT', `${s.inBase}/record-rules`, { principal: { type: 'everyone' }, tableId: s.clients, records: s.offered });
    await s.change(s.roof, { [one]: [s.tower] });
    const closed = await s.linkFor({ mayChange: true }, [page]);
    expect((await s.record(closed.secret, s.roof, at)).body.fields[one]).toBeNull();
    for (const value of [[s.harbour], []]) expect((await s.write(closed.secret, s.roof, { [one]: value }, at)).body.error).toMatchObject({ code: 'notAllowed', message: 'You can read this field but not change it' });
    await s.dropRules();
    // Without the rule there would be more names to choose from, so every link that offers them waits for a yes.
    expect((await s.look(secret, s.boardPage)).status).toBe(404);
    ({ secret } = await s.linkFor());
  });
});

describe('a change that comes second', () => {
  it('is refused, also over a week and with a made-up version, and overwrites nothing', async () => {
    const version = await s.versionOf(secret, s.roof);
    await s.change(s.roof, { [s.name]: 'Roof by Ada' });
    expect((await s.write(secret, s.roof, { [s.name]: 'Mine' }, { version })).code).toBe('conflict');
    expect((await s.cells(s.roof))[s.name]).toBe('Roof by Ada');
    const ofDoor = await s.versionOf(secret, s.door);
    const { secret: another } = await s.linkFor();
    for (const wrong of ['x', ofDoor, `${ofDoor.slice(0, -2)}AA`, await s.versionOf(another, s.roof)]) expect([wrong, (await s.write(secret, s.roof, { [s.name]: 'Mine' }, { version: wrong })).code]).toEqual([wrong, 'conflict']);
    expect((await s.write(secret, s.roof, { [s.name]: 'Roof' })).status).toBe(200);
  });
  it('goes through if another field was changed, and nobody learns which one or that there was one', async () => {
    const version = await s.versionOf(secret, s.roof);
    await s.change(s.roof, { [s.notes]: `${HIDDEN} again` });
    const next = await s.versionOf(secret, s.roof);
    expect(next).not.toBe(version);
    // Another one at each reading, so that this says nothing.
    expect(await s.versionOf(secret, s.roof)).not.toBe(next);
    expect((await s.write(secret, s.roof, { [s.name]: 'Roof!' }, { version })).status).toBe(200);
    await s.write(secret, s.roof, { [s.name]: 'Roof' });
  });
});
