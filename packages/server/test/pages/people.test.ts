import { beforeEach, describe, expect, it } from 'vitest';
import type { Id, NamedUser, ReadComment, WorkspaceSummary } from '@sharetable/shared';
import { list, source, studio } from './studio.ts';
import type { Studio } from './studio.ts';

let s: Studio;
beforeEach(async () => { s = await studio(); });
const basesOf = async (who: string) => ((await s.must(who, 'GET', '/workspaces')).workspaces as WorkspaceSummary[]).flatMap(({ bases }) => bases);

describe('the list of workspaces', () => {
  it('has a base for someone with an interface of it only, with a mark and without any name', async () => {
    const all = await s.must('guest', 'GET', '/workspaces');
    expect(all).toEqual({ workspaces: [{ id: s.workspaceId, name: '', permissions: [], bases: [{ id: s.base, name: '', onlyInterfaces: true }] }] });
    await s.role('guest', 'table', s.log, 'viewer');
    expect(await basesOf('guest')).toEqual([{ id: s.base, name: 'Work' }]);
    // Ada manages access there, so the start page offers her the overview.
    expect(await basesOf('ada')).toEqual([{ id: s.base, name: 'Work', manages: true }]);
  });
  it('has nothing when the interface is in the trash, or for someone without any role', async () => {
    await s.person('stranger', null);
    expect(await basesOf('stranger')).toEqual([]);
    await s.must('ada', 'DELETE', s.inPortal);
    expect(await basesOf('guest')).toEqual([]);
  });
});

describe('people, for someone with an interface only', () => {
  let door: string;
  let record: string;
  const people = new Map<string, Id<'user'>>();
  const comments = () => `${s.records(s.tasks)}/${record}/comments`;
  const say = (who: string, text: string) => s.must(who, 'POST', `${comments()}${who === 'guest' ? door : ''}`, { text });
  const read = async (who: string): Promise<ReadComment[]> => (await s.must(who, 'GET', `${comments()}${who === 'guest' ? door : ''}`)).comments;
  const names = (list: readonly NamedUser[] | undefined) => list?.map(({ name }) => name);
  beforeEach(async () => {
    await s.role('guest', 'interface', s.portal, 'commenter');
    for (const who of ['ben', 'cleo']) { await s.person(who, 'editor'); people.set(who, s.people.get(who)!); }
    door = `?page=${await s.page(list(source(s.tasks, [s.name], { allowComments: true })))}`;
    record = await s.add(s.tasks, { [s.name]: 'House' });
  });

  it('there is no list of them', async () => {
    for (const path of [`${s.inBase}/people`, `${s.inBase}/people${door}`]) expect((await s.send('guest', 'GET', path)).status, path).toBeGreaterThanOrEqual(400);
  });
  it('a mention has a name only if that person has a comment on this record', async () => {
    const both = `@[${people.get('ben')}] and @[${people.get('cleo')}]`;
    const named = async () => names((await read('guest')).find(({ text }) => text === both)?.mentions);
    const { mentions, notTold } = await say('guest', both);
    expect([mentions, notTold]).toEqual([[], []]);
    const { id } = await say('ben', 'Hello');
    expect(await named()).toEqual(['ben']);
    // On another record it says nothing.
    const other = await s.add(s.tasks, { [s.name]: 'Garden' });
    expect((await s.must('guest', 'POST', `${s.records(s.tasks)}/${other}/comments${door}`, { text: both })).mentions).toEqual([]);
    await s.must('ben', 'DELETE', `${comments()}/${id}`);
    expect(await named()).toEqual([]);
  });
  it('who changed, reacted, resolved, removed or assigned something has a name only there, too', async () => {
    const who = await s.field(s.tasks, 'Who', 'singleUser', { notify: true });
    door = `?page=${await s.page(list(source(s.tasks, [s.name, who], { allowComments: true })))}`;
    const mine = (await say('guest', 'Mine')).id;
    const theirs = (await say('guest', 'Gone')).id;
    await s.must('ben', 'PUT', `${comments()}/${mine}/reactions`, { emoji: '👍', on: true });
    await s.must('ben', 'PUT', `${comments()}/${mine}/resolved`, { resolved: true });
    await s.must('ada', 'DELETE', `${comments()}/${theirs}/any`);
    const change = (by: string, fields: object) => s.must(by, 'PATCH', s.records(s.tasks), { records: [{ id: record, fields }] });
    await change('ada', { [who]: s.people.get('guest') });
    await change('ben', { [s.name]: 'House 2' });
    /** Everything that somebody can read about it, and the names in it. */
    const seen = async (reader: string): Promise<string[]> => {
      const at = reader === 'guest' ? door : '';
      const texts = [await s.must(reader, 'GET', `${comments()}${at}`), await s.must(reader, 'GET', `${s.records(s.tasks)}/${record}/history${at}`), await s.must('guest', 'GET', '/me/inbox')];
      return texts.map((one) => ['ada', 'ben'].filter((name) => new RegExp(`"name":"${name}"`, 'i').test(JSON.stringify(one)) || JSON.stringify(one).includes(String(s.people.get(name)))).join());
    };
    expect(await seen('guest')).toEqual(['', '', '']);
    expect((await s.must('guest', 'GET', '/me/inbox')).records).toMatchObject([{ entries: [{ reason: 'assigned', by: null }] }]);
    const [entry] = (await s.must('guest', 'GET', `${s.records(s.tasks)}/${record}/history${door}`)).entries;
    expect(entry).toMatchObject({ kind: 'recordUpdated', via: 'app', by: null });
    const read = (await s.must('guest', 'GET', `${comments()}${door}`)).comments as ReadComment[];
    expect(read.find(({ id }) => id === mine)).toMatchObject({ reactions: [{ emoji: '👍', count: 1, users: [] }], resolved: { by: null } });
    expect((await seen('cleo')).slice(0, 2)).toEqual(['ada,ben', 'ada,ben']);
    // Ben has a name here from now on, and Ada still has none.
    await say('ben', 'Hello');
    expect((await seen('guest')).slice(0, 2)).toEqual(['ben', 'ben']);
  });
  it('colleagues can name them and are told who is not reached', async () => {
    const text = `@[${s.people.get('guest')}] look`;
    expect(names((await say('ben', text)).mentions)).toEqual([]);
    await say('guest', 'Hello');
    const again = await say('ben', text);
    expect([names(again.mentions), again.notTold]).toEqual([['guest'], []]);
    await s.must('ada', 'DELETE', `${s.at(door.slice(6))}/publish`);
    expect(names((await say('ben', text)).notTold)).toEqual(['guest']);
  });
});
