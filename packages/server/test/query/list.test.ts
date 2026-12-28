import { describe, expect, it } from 'vitest';
import { listRecordsSchema, newId } from '@sharetable/shared';
import type { Actor, Id, ListAnswer } from '@sharetable/shared';
import { createComment, removeComment } from '../../src/data/comments/write.ts';
import { deleteRecords, updateRecords } from '../../src/data/records/write.ts';
import { listRecords } from '../../src/data/query/list.ts';
import type { Gate } from '../../src/data/gate.ts';
import { options, p, t, tables, users } from '../records/fixture.ts';
import { notSecret, person, world, unknownField } from './fixture.ts';
import type { World } from './fixture.ts';

const { projects, tasks } = tables;
const session = (userId: Id<'user'>): Actor => ({ kind: 'user', userId, sessionId: newId('session') });
const ada = person({ actor: session(users.ada) });
const list = (w: World, who: Gate, input: object = {}, tableId = projects): Promise<ListAnswer> => listRecords(w.reads, who, tableId, listRecordsSchema.parse(input));
const refused = async (work: Promise<unknown>): Promise<unknown> => { try { await work; return 'answered'; } catch (error) { const { code, message, path = [] } = error as { code: string; message: string; path?: unknown[] }; return [code, message, ...path]; } };
const names = (answer: ListAnswer): unknown[] => answer.records.map((record) => record && record.fields[p.name]);
const asc = (field: string) => ({ field, direction: 'asc' });
const abc = 'abcdefghij'.split('');
const letters = (w: World) => w.create(projects, ...abc.map((name, index) => ({ [p.name]: name, [p.budget]: index })));
const groupsOf = ({ head }: ListAnswer) => head?.groups?.map(({ level, value, start, count }) => [level, typeof value === 'object' && value && 'name' in value ? value.name : value, start, count]);

describe('places of a list', () => {
  it('are answered one stretch at a time, from anywhere', async () => {
    const w = world();
    letters(w);
    const first = await list(w, ada, { sort: [asc('name')], size: 3 });
    expect([first.head?.count, first.start, names(first)]).toEqual([10, 0, ['a', 'b', 'c']]);
    const next = { sort: [asc('name')], list: first.head?.list };
    const middle = await list(w, ada, { ...next, start: 6, size: 2 });
    expect([middle.head, middle.start, names(middle)]).toEqual([null, 6, ['g', 'h']]);
    expect(names(await list(w, ada, { ...next, start: 8, size: 5 }))).toEqual(['i', 'j']);
    expect(names(await list(w, ada, { ...next, start: 50 }))).toEqual([]);
    expect((await list(w, ada, { size: 0 })).head?.count).toBe(10);
  });
  it('do not move when a record goes away or out of sight; it is an empty place', async () => {
    const w = world();
    const ids = letters(w);
    const ben = person({ actor: session(users.ben), rows: notSecret });
    const { head } = await list(w, ben, { sort: [asc('name')], size: 1 });
    deleteRecords(w.store, w.all, { tableId: projects, ids: [ids[1]!] });
    w.update(projects, ids[3]!, { [p.name]: 'secret' });
    w.update(projects, ids[4]!, { [p.name]: 'zz' });
    const answer = await list(w, ben, { sort: [asc('name')], list: head?.list, size: 6 });
    expect(names(answer)).toEqual(['a', null, 'c', null, 'zz', 'f']);
    expect((await list(w, ben, { sort: [asc('name')] })).head?.count).toBe(8);
  });
  it('can begin around a record, wherever it is by now', async () => {
    const w = world();
    const ids = letters(w);
    const near = (id: string, lead: number) => list(w, ada, { sort: [asc('name')], size: 3, start: 1, near: { id, lead } });
    expect([names(await near(ids[6]!, 1)), (await near(ids[6]!, 1)).start]).toEqual([['f', 'g', 'h'], 5]);
    expect([names(await near(ids[0]!, 5)), names(await near(newId('record'), 1))]).toEqual([['a', 'b', 'c'], ['b', 'c', 'd']]);
  });
  it('a record that was just made is there whatever filter and search say, in its place, but never one the person may not see', async () => {
    const w = world();
    const ids = letters(w);
    const [secret] = w.create(projects, { [p.name]: 'bc secret' });
    const ben = person({ actor: session(users.ben), rows: notSecret });
    const input = { sort: [asc('name')], filter: { match: 'any', items: [{ field: 'name', operator: 'is', value: 'a' }, { field: 'name', operator: 'is', value: 'f' }] }, search: 'a', fields: ['name'] };
    const answer = await list(w, ben, { ...input, keep: [ids[2], ids[0], secret, newId('record')] });
    expect([names(answer), answer.head?.count, answer.head?.outside]).toEqual([['a', 'c'], 2, [ids[2]]]);
    // The next one is an ordinary list again, and this one can still be read without the wish.
    expect(names(await list(w, ben, { ...input, list: answer.head?.list }))).toEqual(['a', 'c']);
    expect((await list(w, ben, input)).head).toMatchObject({ count: 1 });
    expect((await list(w, ben, { ...input, keep: [ids[0]] })).head?.outside).toBeUndefined();
  });
  it('come with the number of comments, never about a hidden record, and without any where nobody reads comments', async () => {
    const w = world();
    const [quiet = 'recX', busy = 'recX', secret = 'recX'] = w.create(projects, { [p.name]: 'Quiet' }, { [p.name]: 'Busy' }, { [p.name]: 'My secret' });
    const ada = person({ permissions: { [projects]: ['record.read', 'record.update', 'comment.create'] } });
    const write = (recordId: Id<'record'>, replyTo: Id<'comment'> | null = null) => createComment(w.store, ada, { tableId: projects, recordId, text: 'Hello', replyTo }).id;
    write(busy, write(busy));
    write(secret);
    removeComment(w.store, ada, { tableId: projects, recordId: quiet, commentId: write(quiet) });
    expect((await list(w, ada, {})).comments).toEqual({ [busy]: 2, [secret]: 1 });
    expect((await list(w, person({ rows: notSecret }), {})).comments).toEqual({ [busy]: 2 });
    // It was in sight when the list was opened.
    const limited = person({ rows: notSecret });
    const { head } = await list(w, limited, {});
    updateRecords(w.store, ada, { tableId: projects, records: [{ id: busy, fields: { [p.name]: 'Busy secret' } }] });
    expect(await list(w, limited, { list: head?.list })).not.toHaveProperty('comments');
    const without = person();
    expect(await list(w, { ...without, table: (id) => ({ ...without.table(id), withoutComments: true }) }, {})).not.toHaveProperty('comments');
  });
  it('belong to one person and one request', async () => {
    const w = world();
    letters(w);
    const secret = (await list(w, ada, { sort: [asc('name')] })).head?.list;
    const unknown = ['invalidRequest', 'This list is unknown or was forgotten. Open it again.', 'list'];
    expect(await refused(list(w, ada, { list: secret }))).toEqual(unknown);
    expect(await refused(list(w, ada, { sort: [asc('name')], group: [asc('status')], list: secret }))).toEqual(unknown);
    expect(await refused(list(w, person({ actor: session(users.ben) }), { sort: [asc('name')], list: secret }))).toEqual(unknown);
    expect(await refused(list(w, ada, { list: 'x' }))).toEqual(unknown);
    // Someone else can't throw it away.
    await list(w, person({ actor: session(users.ben) }), { replaces: secret });
    expect(names(await list(w, ada, { sort: [asc('name')], list: secret, size: 1 }))).toEqual(['a']);
    await list(w, ada, { replaces: secret });
    expect(await refused(list(w, ada, { sort: [asc('name')], list: secret }))).toEqual(unknown);
  });
  it('count for the read limit, and are cut to the page limit without the export permission', async () => {
    const w = world({ limits: { sessionRecordsPerHour: 7, pageWithoutExport: 4 } });
    letters(w);
    const ben = person({ actor: session(users.ben), permissions: { [projects]: ['record.read'] } });
    expect((await list(w, ben)).records).toHaveLength(4);
    expect(await refused(list(w, ben))).toEqual(expect.arrayContaining(['readLimitReached']));
  });
});

describe('groups', () => {
  const filled = (w: World) => w.create(projects,
    { [p.name]: 'one', [p.status]: options.done, [p.budget]: 1 }, { [p.name]: 'two', [p.budget]: 5 }, { [p.name]: 'three', [p.status]: options.open, [p.budget]: 2 },
    { [p.name]: 'four', [p.status]: options.done, [p.budget]: 2 }, { [p.name]: 'five', [p.status]: options.done, [p.budget]: 1 });
  it('say where they begin and how many records they have, one inside the other', async () => {
    const w = world();
    filled(w);
    const answer = await list(w, ada, { group: [asc('status'), { field: 'budget', direction: 'desc' }], sort: [asc('name')] });
    expect(groupsOf(answer)).toEqual([[0, null, 0, 1], [1, 5, 0, 1], [0, 'Open', 1, 1], [1, 2, 1, 1], [0, 'Done', 2, 3], [1, 2, 2, 1], [1, 1, 3, 2]]);
    expect(names(answer)).toEqual(['two', 'three', 'four', 'five', 'one']);
  });
  it('keep values apart that sort alike', async () => {
    const w = world();
    w.create(projects, ...['a', 'A', 'a', 'A', 'b'].map((name) => ({ [p.name]: name })), { [p.name]: 'x', [p.tags]: [options.open] }, { [p.name]: 'y', [p.tags]: [options.open, options.done] }, { [p.name]: 'z', [p.tags]: [options.open] });
    const byName = groupsOf(await list(w, ada, { group: [asc('name')], filter: { match: 'all', items: [{ field: 'tags', operator: 'isEmpty' }] } }));
    expect(byName?.map(([, value, , count]) => [value, count]).sort()).toEqual([['A', 2], ['a', 2], ['b', 1]]);
    const byTags = (await list(w, ada, { group: [asc('tags')] })).head?.groups;
    expect(byTags?.map(({ count }) => count).sort()).toEqual([1, 2, 5]);
  });
  it('come from the view unless the request has others, and an own sort leaves them', async () => {
    const w = world();
    filled(w);
    const viewId = w.view(projects, { group: [{ fieldId: p.status, direction: 'asc' }], sort: [{ fieldId: p.budget, direction: 'desc' }] });
    expect(names(await list(w, ada, { viewId }))).toEqual(['two', 'three', 'four', 'one', 'five']);
    expect(groupsOf(await list(w, ada, { viewId, sort: [asc('name')] }))).toHaveLength(3);
    expect(names(await list(w, ada, { viewId, sort: [asc('name')] }))).toEqual(['two', 'three', 'five', 'four', 'one']);
    expect((await list(w, ada, { viewId, group: [] })).head?.groups).toEqual([]);
    const stacks = w.view(projects, { type: 'kanban', stackFieldId: p.status, coverFieldId: null } as never);
    expect(groupsOf(await list(w, ada, { viewId: stacks }))).toHaveLength(3);
  });
  it('are left out if there are too many', async () => {
    const w = world();
    for (let round = 0; round < 41; round += 1) w.create(projects, ...Array.from({ length: 50 }, (_, index) => ({ [p.name]: `n${round}-${index}` })));
    const { head } = await list(w, ada, { group: [asc('name')], size: 1 });
    expect([head?.count, head?.groups]).toEqual([2050, null]);
  });
  it('of a field the person cannot read are not told, and refused when they ask for them', async () => {
    const w = world();
    filled(w);
    const ben = person({ actor: session(users.ben), fields: { [p.budget]: 'hidden' } });
    expect(await refused(list(w, ben, { group: [asc('budget')] }))).toEqual(unknownField);
    const config = { group: [{ fieldId: p.status, direction: 'asc' as const }, { fieldId: p.budget, direction: 'asc' as const }, { fieldId: p.name, direction: 'asc' as const }], mayReveal: true };
    const answer = await list(w, ben, { viewId: w.view(projects, config) });
    expect(answer.head?.groups?.map(({ level }) => level)).toEqual([0, 0, 0]);
    expect(await refused(list(w, ben, { viewId: w.view(projects, { ...config, mayReveal: false }) }))).toEqual(expect.arrayContaining(['notAllowed']));
  });
  it('by links only know the links the person sees', async () => {
    const w = world();
    const [open = 'recX', secret = 'recX'] = w.create(tasks, { [t.title]: 'Dig' }, { [t.title]: 'secret' });
    w.create(projects, { [p.name]: 'one', [p.tasks]: [open] }, { [p.name]: 'two', [p.tasks]: [secret] });
    const ben = person({ actor: session(users.ben), rows: notSecret });
    const answer = await list(w, ben, { group: [asc('tasks')] });
    expect(JSON.stringify(answer)).not.toMatch(new RegExp(`${secret}|secret`));
    expect(answer.head?.groups?.map(({ value }) => value)).toEqual([null, [{ id: open, name: 'Dig' }]]);
  });
});

describe('summaries', () => {
  const ask = (field: string, ...kinds: string[]) => kinds.map((kind) => ({ field, kind }));
  it('cover the whole list and each group', async () => {
    const w = world();
    w.create(projects, { [p.name]: 'a', [p.budget]: 0.1, [p.status]: options.open }, { [p.name]: 'b', [p.budget]: 0.2, [p.status]: options.open }, { [p.name]: 'b', [p.budget]: 4 }, { [p.name]: 'c' });
    const summaries = [...ask('budget', 'sum', 'average', 'median', 'min', 'max', 'filled', 'empty'), ...ask('name', 'unique')];
    const { head } = await list(w, ada, { group: [asc('status')], summaries, size: 0 });
    expect(head?.summaries).toEqual([4.3, 1.43333333333333, 0.2, 0.1, 4, 3, 1, 3]);
    expect(head?.groups?.map((group) => group.summaries)).toEqual([[4, 4, 4, 4, 4, 1, 1, 2], [0.3, 0.15, 0.15, 0.1, 0.2, 2, 0, 2]]);
  });
  it('follow filter and rules, and know the first and last day', async () => {
    const w = world();
    w.create(projects, { [p.name]: 'a', [p.budget]: 1 }, { [p.name]: 'secret', [p.budget]: 100 }, { [p.name]: 'b', [p.budget]: 2 });
    const ben = person({ actor: session(users.ben), rows: notSecret });
    expect((await list(w, ben, { summaries: ask('budget', 'sum', 'max') })).head?.summaries).toEqual([3, 2]);
    expect((await list(w, ada, { filter: { match: 'all', items: [{ field: 'budget', operator: 'gt', value: 50 }] }, summaries: [...ask('budget', 'sum'), ...ask('created', 'min', 'max')] })).head?.summaries)
      .toEqual([100, '2026-12-25T10:00:00.000Z', '2026-12-25T10:00:00.000Z']);
    expect((await list(w, ada, { filter: { match: 'all', items: [{ field: 'budget', operator: 'gt', value: 5000 }] }, summaries: ask('budget', 'sum', 'average', 'filled') })).head?.summaries).toEqual([0, null, 0]);
  });
  it('are refused where they make no sense or the field is hidden', async () => {
    const w = world();
    expect(await refused(list(w, ada, { summaries: ask('name', 'sum') }))).toEqual(['invalidRequest', 'This field has no such summary', 'summaries', 0, 'kind']);
    expect(await refused(list(w, person({ fields: { [p.budget]: 'hidden' } }), { summaries: ask('budget', 'sum') }))).toEqual(unknownField);
  });
});
