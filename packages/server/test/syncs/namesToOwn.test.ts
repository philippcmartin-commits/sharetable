import type { Id } from '@sharetable/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { refused } from '../automationApi/office.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

/** The tasks of the source link to firms that don't go along, so the copy has only their names. Those are linked to a table that the base of the copy has itself. */
let h: House;
let firms: Id<'table'>;
let firm: Id<'field'>;
let link: Id<'field'>;
let copy: Copy;
let own: Id<'table'>;
let ownName: Id<'field'>;
let follows: Id<'field'>;
let tasks: Id<'record'>[];
let source: { elm: Id<'record'>; oak: Id<'record'> };

const linked = async (): Promise<unknown[]> => (await h.column(h.clients, copy.tableId, follows)).map((cell) => (cell ? (cell as { name: string }[]).map(({ name }) => name) : null));
const here = (): Promise<unknown[]> => h.column(h.clients, own, ownName);
const names = `/names`;
const path = (): string => `${h.syncsOf(h.clients)}/${copy.id}`;
const ask = (more: object = {}): object => ({ namesFieldId: copy.of(link), table: { id: own }, makes: true, name: 'Client', withReverse: true, ...more });
const follow = async (more: object = {}) => { const made = await h.work.must('ada', 'POST', `${path()}${names}`, ask(more)); follows = made.fieldId; await h.settled(); return made; };
const link2 = (index: number, ...ids: string[]) => h.change(h.work.base, h.work.tasks, tasks[index]!, { [link]: ids });
const rowOf = async (index: number): Promise<Id<'record'>> => (await h.rows(h.clients, copy.tableId))[index]!.id;
const kinds = async (): Promise<string[]> => (await h.log(copy.id)).map(({ kind }) => kind);
/** Nothing of all this may ever be seen in the source. */
const inSource = async () => ({ tasks: await h.rows(h.work.base, h.work.tasks), firms: await h.rows(h.work.base, firms) });

beforeEach(async () => {
  h = await house();
  const made = await h.table(h.work.base, 'Firms', [{ name: 'Firm', type: 'text', options: {} }]);
  [firms, firm] = [made.id, made.fields[0]!];
  link = await h.field(h.work.base, h.work.tasks, { name: 'For', type: 'link', options: { tableId: firms, withReverse: true, single: false } });
  source = { elm: await h.work.add(firms, { [firm]: 'Elm' }), oak: await h.work.add(firms, { [firm]: 'Oak' }) };
  tasks = [await h.work.add(h.work.tasks, { [h.work.name]: 'Poster', [link]: [source.elm, source.oak] }), await h.work.add(h.work.tasks, { [h.work.name]: 'Flyer', [link]: [source.elm] })];
  copy = await h.sync([h.work.name, link], { back: [h.work.name] });
  const table = await h.table(h.clients, 'My clients', [{ name: 'Name', type: 'text', options: {} }, { name: 'City', type: 'text', options: {} }]);
  [own, ownName] = [table.id, table.fields[0]!];
});

describe('names of a copy that are linked to a table of its own base', () => {
  it('finds each by its name, makes the missing ones once, and shows them on the other side', async () => {
    const elm = await h.add(h.clients, own, { [ownName]: ' Elm ' });
    const before = await inSource();
    await follow();
    expect(await linked()).toEqual([[' Elm ', 'Oak'], [' Elm ']]);
    expect(await here()).toEqual([' Elm ', 'Oak']);
    expect((await h.rows(h.clients, own))[0]!.id).toBe(elm);
    expect(await inSource()).toEqual(before);
    const events = h.events(own) + h.events(copy.tableId);
    await h.work.must('ada', 'POST', `${path()}/compare`);
    await h.settled();
    expect(h.events(own) + h.events(copy.tableId)).toBe(events);
  });
  it('makes nothing unless that was wanted, and links a name as soon as somebody makes its record', async () => {
    await follow({ makes: false });
    expect([await linked(), await here()]).toEqual([[null, null], []]);
    await h.add(h.clients, own, { [ownName]: 'Elm' });
    await h.settled();
    expect(await linked()).toEqual([['Elm'], ['Elm']]);
    const other = await h.add(h.clients, own, { [ownName]: 'Ash' });
    await h.change(h.clients, own, other, { [ownName]: 'Oak' });
    await h.settled();
    expect(await linked()).toEqual([['Elm', 'Oak'], ['Elm']]);
  });
  it('makes the table in the same step', async () => {
    const made = await follow({ table: { name: 'Fresh' } });
    expect(await linked()).toEqual([['Elm', 'Oak'], ['Elm']]);
    expect((await h.rows(h.clients, made.tableId)).map(({ fields }) => Object.values(fields)[0])).toEqual(['Elm', 'Oak']);
  });
  it('follows a link that comes, goes and comes back', async () => {
    await follow();
    await link2(0, source.oak);
    await link2(1, source.elm, source.oak);
    await h.settled();
    expect(await linked()).toEqual([['Oak'], ['Elm', 'Oak']]);
    await link2(0);
    await h.settled();
    expect(await linked()).toEqual([null, ['Elm', 'Oak']]);
    await link2(0, source.elm);
    await h.settled();
    expect(await linked()).toEqual([['Elm'], ['Elm', 'Oak']]);
    // What the sync made stays, also when no name leads to it.
    expect(await here()).toEqual(['Elm', 'Oak']);
  });
  it('gives a record that it made the new name, but never one of somebody here', async () => {
    const elm = await h.add(h.clients, own, { [ownName]: 'Elm' });
    await follow();
    await h.change(h.work.base, firms, source.elm, { [firm]: 'Elm & Sons' });
    await h.change(h.work.base, firms, source.oak, { [firm]: 'Oak & Sons' });
    await h.settled();
    expect(await here()).toEqual(['Elm', 'Oak & Sons']);
    expect(await linked()).toEqual([['Elm', 'Oak & Sons'], ['Elm']]);
    expect((await h.rows(h.clients, own))[0]!.id).toBe(elm);
    // One that somebody renamed here is theirs from then on.
    await h.change(h.clients, own, (await h.rows(h.clients, own))[1]!.id, { [ownName]: 'Mine' });
    await h.change(h.work.base, firms, source.oak, { [firm]: 'Oak again' });
    await h.settled();
    expect(await here()).toEqual(['Elm', 'Mine']);
    expect(await linked()).toEqual([['Elm', 'Mine'], ['Elm']]);
  });
  it('leaves what people linked themselves, and does not bring back what they took away', async () => {
    const [elm, ash] = [await h.add(h.clients, own, { [ownName]: 'Elm' }), await h.add(h.clients, own, { [ownName]: 'Ash' })];
    await follow();
    const oak = (await h.rows(h.clients, own))[2]!.id;
    await h.change(h.clients, copy.tableId, await rowOf(0), { [follows]: [ash, oak] });
    await h.settled();
    await h.work.must('ada', 'POST', `${path()}/compare`);
    await h.settled();
    expect(await linked()).toEqual([['Ash', 'Oak'], ['Elm']]);
    // The name leaves the source, and what somebody linked stays.
    await link2(0, source.elm);
    await h.settled();
    expect(await linked()).toEqual([['Ash'], ['Elm']]);
    await link2(0);
    await h.settled();
    await link2(0, source.elm);
    await h.settled();
    expect(await linked()).toEqual([['Ash', 'Elm'], ['Elm']]);
    expect((await h.rows(h.clients, own))[0]!.id).toBe(elm);
  });
  it('leaves a link that somebody took away and then made again themselves', async () => {
    await follow();
    const own = (await h.rows(h.clients, copy.tableId))[1]!.fields[follows] as { id: string }[];
    for (const ids of [[], own.map(({ id }) => id)]) { await h.change(h.clients, copy.tableId, await rowOf(1), { [follows]: ids }); await h.settled(); }
    await link2(1);
    await h.settled();
    expect(await linked()).toEqual([['Elm', 'Oak'], ['Elm']]);
  });
  it('keeps a link that was there before the name came', async () => {
    await follow({ makes: false });
    const birch = await h.add(h.clients, own, { [ownName]: 'Birch' });
    await h.change(h.clients, copy.tableId, await rowOf(1), { [follows]: [birch] });
    const there = await h.work.add(firms, { [firm]: 'Birch' });
    await link2(1, there);
    await h.settled();
    await link2(1);
    await h.settled();
    expect(await linked()).toEqual([null, ['Birch']]);
  });
  it('links nothing if several records here have the name, and says so once', async () => {
    const [first] = [await h.add(h.clients, own, { [ownName]: 'Elm' }), await h.add(h.clients, own, { [ownName]: 'Elm' })];
    await follow();
    expect(await linked()).toEqual([['Oak'], null]);
    await h.work.must('ada', 'POST', `${path()}/compare`);
    await h.settled();
    expect((await kinds()).filter((kind) => kind === 'namesShared')).toHaveLength(1);
    await h.change(h.clients, own, first!, { [ownName]: 'Elm, Bonn' });
    await h.settled();
    expect(await linked()).toEqual([['Oak', 'Elm'], ['Elm']]);
  });
  it('does not make a record again that somebody deleted here, and links it when it comes back', async () => {
    await follow();
    const [elm] = await h.rows(h.clients, own);
    await h.trash(h.clients, own, [elm!.id]);
    await h.settled();
    await h.work.must('ada', 'POST', `${path()}/compare`);
    await h.settled();
    expect(await here()).toEqual(['Oak']);
    expect(await linked()).toEqual([['Oak'], null]);
    await h.work.must('ada', 'POST', `/bases/${h.clients}/trash/restore`, { ids: [elm!.id] });
    await h.settled();
    expect((await linked()).map((one) => (one as string[]).toSorted())).toEqual([['Elm', 'Oak'], ['Elm']]);
  });
  it('one record stands for two of the source with the same name, until one of them is called otherwise', async () => {
    const twin = await h.work.add(firms, { [firm]: 'Elm' });
    await link2(1, twin);
    await h.settled();
    await follow();
    expect(await linked()).toEqual([['Elm', 'Oak'], ['Elm']]);
    await h.change(h.work.base, firms, twin, { [firm]: 'Elm Two' });
    await h.settled();
    expect(await linked()).toEqual([['Elm', 'Oak'], ['Elm Two']]);
    expect(await here()).toEqual(['Elm', 'Oak', 'Elm Two']);
    // What somebody took away stays away, whatever it is called.
    const third = await h.work.add(firms, { [firm]: 'Elm' });
    await link2(1, third);
    await h.settled();
    await h.change(h.clients, copy.tableId, await rowOf(1), { [follows]: [] });
    await h.settled();
    await h.change(h.work.base, firms, third, { [firm]: 'Elm Three' });
    await h.settled();
    expect(await linked()).toEqual([['Elm', 'Oak'], null]);
  });
});

describe('a link that follows names', () => {
  it('rests with its sync, and catches up', async () => {
    await follow();
    await h.work.must('ada', 'POST', `${path()}/pause`);
    await link2(1, source.oak);
    await h.change(h.work.base, firms, source.oak, { [firm]: 'Oak & Sons' });
    await h.trash(h.clients, own, [(await h.rows(h.clients, own))[0]!.id]);
    await h.settled();
    expect(await linked()).toEqual([['Oak'], null]);
    await h.work.must('ada', 'POST', `${path()}/resume`);
    await h.settled();
    expect(await linked()).toEqual([['Oak & Sons'], ['Oak & Sons']]);
  });
  it('waits while its table or itself is in the trash, and catches up', async () => {
    await follow();
    for (const [remove, id] of [[`/bases/${h.clients}/tables/${own}`, own], [`${h.tableOf(h.clients, copy.tableId)}/fields/${follows}`, follows]] as const) {
      await h.work.must('ada', 'DELETE', remove);
      await link2(1, id === own ? source.oak : source.elm);
      await h.settled();
      expect((await h.view(copy.id)).state).toBe('on');
      await h.work.must('ada', 'POST', `/bases/${h.clients}/trash/restore`, { id });
      await h.settled();
      expect((await linked())[1]).toEqual(id === own ? ['Oak'] : ['Elm']);
    }
  });
  it('is an ordinary one, with all it has, when it stops, when the sync ends, and when the names become links', async () => {
    await follow();
    await h.work.must('ada', 'DELETE', `${path()}${names}/${follows}`);
    await link2(1, source.oak);
    await h.settled();
    expect(await linked()).toEqual([['Elm', 'Oak'], ['Elm']]);
    expect((await h.view(copy.id)).names).toEqual([]);
    const first = follows;
    await follow({ name: 'Second' });
    await h.work.must('ada', 'PATCH', path(), { along: [{ sourceTableId: firms, fields: [{ fieldId: firm }] }] });
    await h.settled();
    expect(await kinds()).toContain('namesEnded');
    expect((await h.view(copy.id)).names).toEqual([]);
    expect(await linked()).toEqual([['Elm', 'Oak'], ['Oak']]);
    await h.work.must('ada', 'DELETE', path());
    follows = first;
    expect(await linked()).toEqual([['Elm', 'Oak'], ['Elm']]);
  });
  it('is no longer followed when somebody makes a text of it', async () => {
    await follow();
    await h.work.must('ada', 'PATCH', `${h.tableOf(h.clients, copy.tableId)}/fields/${follows}`, { acceptLoss: true, field: { type: 'text', options: {} } });
    await link2(1, source.oak);
    await h.settled();
    expect(await h.column(h.clients, copy.tableId, follows)).toEqual(['Elm, Oak', 'Elm']);
    expect((await h.view(copy.id)).names).toEqual([]);
  });
});

describe('what may not be linked', () => {
  it('a field without names, a table that is closed or elsewhere, the same twice, and new records where no names are typed', async () => {
    const post = (more: object) => h.work.send('ada', 'POST', `${path()}${names}`, ask(more));
    await refused(post({ namesFieldId: copy.of(h.work.name) }), 'conflict');
    await refused(post({ table: { id: firms } }), 'notFound');
    await refused(post({ namesFieldId: link }), 'notFound');
    await refused(post({ table: { id: copy.tableId } }), 'conflict');
    const numbers = await h.table(h.clients, 'Numbers', [{ name: 'Number', type: 'number', options: { precision: 0 } }]);
    await refused(post({ table: { id: numbers.id } }), 'conflict');
    // From the other side there is nothing to link.
    await refused(h.work.send('ada', 'POST', `${h.syncsOf(h.work.base)}/${copy.id}${names}`, ask()), 'notFound');
    await follow();
    await refused(post({ name: 'Again' }), 'conflict');
    // Nothing is left of what was refused.
    await refused(post({ table: { name: 'My clients' } }), 'conflict');
    expect((await h.view(copy.id)).names).toEqual([{ fieldId: follows, namesFieldId: copy.of(link), makes: true }]);
  });
});

describe('a duplicate of the whole base', () => {
  it('has ordinary links with the same records, and only the original goes on following', async () => {
    await follow();
    const { id } = await h.work.must('ada', 'POST', `/bases/${h.clients}/duplicate`, {});
    await h.work.running.parts.moving.settled();
    const { baseId, status } = await h.work.must('ada', 'GET', `/moves/${id}`);
    expect(status).toBe('ready');
    const { tables } = await h.work.must('ada', 'GET', `/bases/${baseId}`);
    const [twin, contacts] = ['Tasks', 'My clients'].map((name) => tables.find((one: { name: string }) => one.name === name));
    expect([twin.sync, contacts.sync]).toEqual([undefined, undefined]);
    const twinLink = twin.fields.find(({ name }: { name: string }) => name === 'Client');
    expect(twinLink).toMatchObject({ type: 'link', options: { tableId: contacts.id } });
    const inTwin = async () => (await h.column(baseId, twin.id, twinLink.id)).map((cell) => (cell as { name: string }[]).map(({ name }) => name));
    expect(await inTwin()).toEqual([['Elm', 'Oak'], ['Elm']]);
    expect((await h.work.must('ada', 'GET', `/bases/${baseId}/arrival`)).left).toContainEqual(expect.objectContaining({ where: 'Tasks', why: expect.stringContaining('kept up to date by a sync') }));

    await h.change(h.work.base, firms, source.elm, { [firm]: 'Elm & Co' });
    await link2(1, source.oak);
    await h.settled();
    expect(await linked()).toEqual([['Elm & Co', 'Oak'], ['Oak']]);
    expect(await inTwin()).toEqual([['Elm', 'Oak'], ['Elm']]);
    expect(h.work.running.parts.store.db.prepare('SELECT count(*) AS n FROM sync_names').get()).toEqual({ n: 1 });
  });
});
