import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { createComment, removeComment, setReaction } from '../../src/data/comments/write.ts';
import { recalculateFields } from '../../src/data/calculation/recalculate.ts';
import { createRecords, deleteRecords, updateRecords } from '../../src/data/records/write.ts';
import { createField, createView, removeBase, restorePlace } from '../../src/data/structure/index.ts';
import type { Builder } from '../../src/data/structure/index.ts';
import { contentSite } from '../handlers/contentSite.ts';
import type { ContentSite, Member } from '../handlers/contentSite.ts';
import { baseId, gate, p, t, tables, users, where } from '../records/fixture.ts';
import { Screen, brief, changedIn, pause, rules, until } from './screen.ts';
import type { News } from './screen.ts';

type RecordId = Id<'record'>;
const { projects, tasks } = tables;
const all = gate();
let site: ContentSite;
let ann: Member;
let ben: Member;
let rule: ReturnType<typeof rules>;
let count = 0;
beforeAll(async () => { site = await contentSite({ live: { delayMs: 25, changedAtOnce: 5, messageLength: 50_000 } }); rule = rules(site); });
/** Ann has the export permission, so no read limit. Ben sees no project whose name contains "secret". */
beforeEach(async () => {
  count += 1;
  site.limits.records = 1000;
  ann = await site.member(`Ann${count}`, 'owner');
  ben = await site.member(`Ben${count}`, 'editor');
  rule.rows(ben.id, projects, where(p.name, 'doesNotContain', 'secret'));
});
const make = (name: string): RecordId => site.create(projects, { [p.name]: name });
const save = (id: RecordId, fields: Record<string, unknown>) => { updateRecords(site.store, all, { tableId: projects, records: [{ id, fields }] }); };
const createMany = (length: number, name: string): RecordId[] => createRecords(site.store, all, { tableId: projects, records: Array.from({ length }, () => ({ fields: { [p.name]: name } })) }).records.map((record) => record.id);
const open = async (who: Member, watched: Partial<Record<Id<'table'>, readonly string[]>>): Promise<Screen> => {
  const screen = await (await Screen.open(site, who)).watch(watched);
  screen.take();
  return screen;
};

describe('changes close together', () => {
  it('are one message, with each record once and as it is at the end', async () => {
    const [one, two, three] = [make('One'), make('Two'), make('Three')];
    const screen = await open(ben, { [projects]: [one, two, three] });
    save(one, { [p.name]: 'a' });
    save(two, { [p.name]: 'secret' });
    save(one, { [p.name]: 'b' });
    save(two, { [p.name]: 'Two back' });
    deleteRecords(site.store, all, { tableId: projects, ids: [three] });
    const [short] = createMany(1, 'Short');
    deleteRecords(site.store, all, { tableId: projects, ids: [short as RecordId] });
    const news = await screen.news();
    expect(brief(news)).toEqual([[projects, [one, two], [three]]]);
    expect(changedIn(news, projects).map(({ revision, fields }) => [revision, fields[p.name]])).toEqual([[3, 'b'], [3, 'Two back']]);
  });
  it('that lie further apart come in their order', async () => {
    const id = make('0');
    const screen = await open(ben, { [projects]: [id] });
    for (let step = 1; step <= 8; step += 1) { save(id, { [p.name]: String(step) }); if (step % 2) await until('the delivery', () => site.live.isIdle); }
    const revisions = changedIn(await screen.news(), projects).map((record) => record.revision);
    expect(revisions.length).toBeGreaterThan(3);
    expect(revisions).toEqual([...revisions].sort((a, b) => a - b));
    expect(new Set(revisions).size).toBe(revisions.length);
    expect(revisions.at(-1)).toBe(9);
  });
  it('count for the records named before a new watch', async () => {
    const [one, two] = [make('One'), make('Two')];
    const screen = await open(ben, { [projects]: [one] });
    deleteRecords(site.store, all, { tableId: projects, ids: [one] });
    await screen.watch({ [projects]: [one, two] });
    // Once as a change and once as the answer to its name.
    expect(brief(await screen.news())).toEqual([[projects, [], [one]], [projects, [], [one]]]);
    await screen.watch({ [tasks]: [] });
    save(two, { [p.name]: 'Nobody looks' });
    expect(await screen.news()).toEqual([]);
  });
});

describe('"table" comes instead of records', () => {
  it('when more changed at once than the limit, counted by what this person sees', async () => {
    const screens = [await open(ann, { [projects]: [] }), await open(ben, { [projects]: [] })];
    createMany(4, 'Open');
    createMany(3, 'secret');
    const [anns, bens] = [await screens[0]!.news(), await screens[1]!.news()];
    expect(anns).toEqual([{ type: 'table', tableId: projects }]);
    expect(changedIn(bens, projects)).toHaveLength(4);
    createMany(20, 'secret');
    expect(await screens[1]!.news()).toEqual([]);
    const five = createMany(5, 'Open');
    expect(brief(await screens[1]!.news())).toEqual([[projects, five, []]]);
  });
  it('with those that are gone said before', async () => {
    const id = make('Roof');
    const screen = await open(ben, { [projects]: [id] });
    save(id, { [p.name]: 'secret' });
    createMany(6, 'Open');
    expect(brief(await screen.news())).toEqual([[projects, [], [id]], { type: 'table', tableId: projects }]);
  });
  it('when a message would get very long', async () => {
    const id = site.create(tasks, { [t.title]: 'Dig' });
    const screen = await open(ben, { [tasks]: [id] });
    updateRecords(site.store, all, { tableId: tasks, records: [{ id, fields: { [t.notes]: 'x'.repeat(60_000) } }] });
    expect(await screen.news()).toEqual([{ type: 'table', tableId: tasks }]);
  });
  it('but the edits of others never use up what someone wants to read, and tabs do not count more than once', async () => {
    const id = make('Roof');
    const tabs = [];
    for (let index = 0; index < 5; index += 1) tabs.push(await open(ben, { [projects]: [id] }));
    site.limits.records = 4;
    for (let step = 0; step < 4; step += 1) {
      save(id, { [p.name]: `Step ${step}` });
      for (const tab of tabs) expect(changedIn(await tab.news(), projects)).toHaveLength(1);
    }
    for (let step = 0; step < 4; step += 1) expect((await ben.send('GET', `${projects}/records/${id}`)).status).toBe(200);
    save(id, { [p.name]: 'One too many' });
    for (const tab of tabs) expect(await tab.news()).toEqual([{ type: 'table', tableId: projects }]);
  });
  it('when the limit for records in live updates is used up, but not for whoever may export', async () => {
    const id = make('Roof');
    const screens = [await open(ben, { [projects]: [id] }), await open(ann, { [projects]: [id] })];
    site.limits.records = 3;
    createMany(2, 'secret');
    createMany(2, 'Open');
    expect(changedIn(await screens[0]!.news(), projects)).toHaveLength(2);
    createMany(1, 'Open');
    expect(changedIn(await screens[0]!.news(), projects)).toHaveLength(1);
    createMany(1, 'secret');
    expect(await screens[0]!.news()).toEqual([]);
    save(id, { [p.name]: 'Attic' });
    expect(await screens[0]!.news()).toEqual([{ type: 'table', tableId: projects }]);
    deleteRecords(site.store, all, { tableId: projects, ids: [id] });
    expect(brief(await screens[0]!.news())).toEqual([[projects, [], [id]]]);
    expect(brief(await screens[1]!.news()).at(-1)).toEqual([projects, [], [id]]);
  });
});

it('what only the clock changed is sent too', async () => {
  const id = make('Roof');
  const screen = await open(ben, { [projects]: [id] });
  site.store.transaction(baseId, { userId: null, via: 'clock' }, (stage) => { stage.setComputed(projects, id, p.count, 5); recalculateFields(stage, []); }, () => undefined);
  expect(changedIn(await screen.news(), projects)[0]?.fields[p.count]).toBe(5);
});

describe('comments', () => {
  const by = (who: Member) => gate({ actor: { kind: 'user', userId: who.id, sessionId: newId('session') }, userId: who.id, permissions: { [projects]: ['record.read', 'comment.create'] } });
  it('are mentioned once per record, new ones, reactions, and both taken away', async () => {
    const id = make('Roof');
    const place = { tableId: projects, recordId: id };
    const screen = await open(ben, { [projects]: [], [tasks]: [] });
    const told: News[] = [{ type: 'comments', ...place, count: 1 }];
    const { id: commentId } = createComment(site.store, by(ann), { ...place, text: 'My secret words', replyTo: null });
    setReaction(site.store, by(ann), { ...place, commentId, emoji: '👍', on: true });
    expect(await screen.news()).toEqual(told);
    const events = () => Number(site.w.db.prepare('SELECT count(*) AS n FROM events').get()?.['n']);
    const before = events();
    setReaction(site.store, by(ann), { ...place, commentId, emoji: '👍', on: false });
    expect(await screen.news()).toEqual(told);
    setReaction(site.store, by(ann), { ...place, commentId, emoji: '👍', on: false });
    expect(await screen.news()).toEqual([]);
    removeComment(site.store, by(ann), { ...place, commentId });
    expect(await screen.news()).toEqual([{ type: 'comments', ...place, count: 0 }]);
    expect(events()).toBe(before);
    expect(screen.texts.join()).not.toMatch(/words|👍/);
  });
  it('of a hidden record are not mentioned', async () => {
    const place = { tableId: projects, recordId: make('secret') };
    const screen = await open(ben, { [projects]: [place.recordId] });
    const { id: commentId } = createComment(site.store, by(ann), { ...place, text: 'x', replyTo: null });
    removeComment(site.store, by(ann), { ...place, commentId });
    expect(await screen.news()).toEqual([]);
  });
});

describe('"structure"', () => {
  const builder: Builder = { gate: gate({ userId: users.ada, permissions: { [projects]: ['record.read', 'schema.manage', 'view.personal', 'view.manage'] } }), may: () => true, mayInTrash: () => true };
  const context = () => ({ db: site.w.db, store: site.store, clock: () => site.w.accounts.clock().getTime() });
  it('comes for fields and views, once for several, and only to those who can open the base', async () => {
    const stranger = await site.member(`Cai${count}`, null);
    const id = make('Roof');
    const screens = [await open(ben, { [projects]: [id] }), await open(stranger, { [projects]: [id] })];
    createView(context(), builder, { baseId, tableId: projects }, { name: `V${count}`, personal: false, config: { type: 'grid', filter: null, sort: [], fields: [], color: null, mayReveal: false, group: [], rowHeight: 'short' } } as never);
    save(id, { [p.name]: 'Attic' });
    // A view leaves the records as they are, so their changes are sent too.
    expect(brief(await screens[0]!.news())).toEqual([{ type: 'structure', baseId }, [projects, [id], []]]);
    createField(context(), builder, { baseId, tableId: projects }, { name: `F${count}`, description: '', type: 'text', options: {} } as never);
    createField(context(), builder, { baseId, tableId: projects }, { name: `G${count}`, description: '', type: 'text', options: {} } as never);
    save(id, { [p.name]: 'Cellar' });
    expect(await screens[0]!.news()).toEqual([{ type: 'structure', baseId }]);
    save(id, { [p.name]: 'Door' });
    expect(changedIn(await screens[0]!.news(), projects)[0]?.fields[p.name]).toBe('Door');
    expect(await screens[1]!.news()).toEqual([]);
  });
  it('is "access" when the base went to the trash, and comes again when it is back', async () => {
    const id = make('Roof');
    const screen = await open(ben, { [projects]: [id] });
    removeBase(context(), builder, baseId);
    expect(await screen.news()).toEqual([{ type: 'access' }]);
    restorePlace(context(), builder, baseId);
    expect(await screen.news()).toEqual([{ type: 'structure', baseId }]);
    save(id, { [p.name]: 'Back' });
    expect(changedIn(await screen.news(), projects)).toHaveLength(1);
  });
});

it('many screens at once all get the same end, whatever each of them named', async () => {
  const id = make('0');
  const screens = await Promise.all(Array.from({ length: 12 }, async () => open(ben, { [projects]: [id] })));
  for (let step = 1; step <= 30; step += 1) { save(id, { [p.name]: String(step) }); if (step % 5 === 0) await pause(7); }
  for (const screen of screens) await until('the last change', () => changedIn(screen.waiting, projects).at(-1)?.fields[p.name] === '30');
  expect(site.liveLogs).toEqual([]);
});
