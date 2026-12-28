import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { recalculate } from '../../src/data/calculation/recalculate.ts';
import { createRecords, deleteRecords, restoreRecords, updateRecords } from '../../src/data/records/write.ts';
import { contentSite } from '../handlers/contentSite.ts';
import type { ContentSite, Member } from '../handlers/contentSite.ts';
import { baseId, c, gate, p, t, tables, where } from '../records/fixture.ts';
import { Screen, brief, changedIn, rules } from './screen.ts';

type RecordId = Id<'record'>;
const { projects, tasks, contracts } = tables;
const all = gate();
/** Lookups of projects: the titles of their tasks, and what those tasks mention. */
const look = { titles: newId('field'), mentions: newId('field') };
let site: ContentSite;
let ann: Member;
let ben: Member;
let rule: ReturnType<typeof rules>;
let count = 0;

beforeAll(async () => {
  site = await contentSite({ recalculate });
  const add = site.w.db.prepare("INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, 'lookup', ?, 60, 't')");
  add.run(look.titles, projects, 'titles', JSON.stringify({ linkFieldId: p.tasks, targetFieldId: t.title, filter: null }));
  add.run(look.mentions, projects, 'mentions', JSON.stringify({ linkFieldId: p.tasks, targetFieldId: t.mentions, filter: null }));
  site.w.db.prepare('UPDATE fields SET options = ? WHERE id = ?').run(JSON.stringify({ formula: `{${t.title}}`, result: 'text', timeZone: 'UTC' }), t.label);
  site.store.memory.schemaChanged(baseId);
  rule = rules(site);
});
/** Ann sees everything. Ben is an editor who sees no record whose name contains "secret". */
beforeEach(async () => {
  count += 1;
  ann = await site.member(`Ann${count}`, 'editor');
  ben = await site.member(`Ben${count}`, 'editor');
  rule.rows(ben.id, projects, where(p.name, 'doesNotContain', 'secret'));
  rule.rows(ben.id, tasks, where(t.title, 'doesNotContain', 'secret'));
});
const make = (tableId: Id<'table'>, fields: Record<string, unknown>): RecordId => site.create(tableId, fields);
const save = (tableId: Id<'table'>, id: RecordId, fields: Record<string, unknown>) => { updateRecords(site.store, all, { tableId, records: [{ id, fields }] }); };
const open = async (who: Member, watched: Partial<Record<Id<'table'>, readonly string[]>>): Promise<Screen> => {
  const screen = await (await Screen.open(site, who)).watch(watched);
  expect(screen.take()).toEqual([{ type: 'ready' }]);
  return screen;
};

describe('a changed record', () => {
  it('comes to everyone who sees it, as a query would give it', async () => {
    const id = make(projects, { [p.name]: 'Roof', [p.budget]: 7 });
    rule.field(ben.id, p.budget, 'hidden');
    const screens = await Promise.all([ann, ben].map((who) => open(who, { [projects]: [] })));
    save(projects, id, { [p.name]: 'Roof 2' });
    for (const [index, who] of [ann, ben].entries()) {
      const news = await screens[index]!.news();
      const { readAt: _, ...record } = (await who.send('GET', `${projects}/records/${id}`)).body;
      expect(news).toEqual([{ type: 'records', tableId: projects, changed: [record], gone: [] }]);
      expect(p.budget in changedIn(news, projects)[0]!.fields).toBe(who === ann);
    }
  });
  it('through the time alone comes only to those who see the result, with the same revision', async () => {
    const id = make(projects, { [p.name]: 'Roof' });
    rule.field(ben.id, p.count, 'hidden');
    const [forAnn, forBen] = [await open(ann, { [projects]: [] }), await open(ben, { [projects]: [] })];
    const { revision } = (await ann.send('GET', `${projects}/records/${id}`)).body as { revision: number };
    site.store.transaction(baseId, { userId: null, via: 'clock' }, (stage) => { stage.setComputed(projects, id, p.count, 5); }, () => undefined);
    expect(changedIn(await forAnn.news(), projects)).toMatchObject([{ id, revision, fields: { [p.count]: 5 } }]);
    // What comes first for Ben is the next real change.
    save(projects, id, { [p.name]: 'Roof 2' });
    expect(changedIn(await forBen.news(), projects)).toMatchObject([{ id, revision: revision + 1 }]);
    expect(forBen.take()).toEqual([]);
  });
  it('of a table or base that this person cannot open, or that is not watched, is never mentioned', async () => {
    const stranger = await site.member(`Cai${count}`, null);
    rule.role(ben.id, 'table', tasks, 'none');
    const id = make(tasks, { [t.title]: 'Dig' });
    const screens = [await open(ben, { [tasks]: [] }), await open(stranger, { [tasks]: [], [projects]: [] }), await open(ann, { [projects]: [] })];
    save(tasks, id, { [t.title]: 'Dig 2' });
    expect(await Promise.all(screens.map((screen) => screen.news()))).toEqual([[], [], []]);
    // The table is there, but in another base than the one watched.
    const other = await (await Screen.open(site, ann)).watch({ [tasks]: [id] }, newId('base'));
    expect(brief(await other.news())).toEqual([{ type: 'ready' }, [tasks, [], [id]]]);
    save(tasks, id, { [t.title]: 'Dig 3' });
    expect(await other.news()).toEqual([]);
  });
});

describe('a record rule', () => {
  it('lets records come and go, and says "gone" once and only for those on the screen', async () => {
    const [named, other] = [make(projects, { [p.name]: 'One' }), make(projects, { [p.name]: 'Two' })];
    const screen = await open(ben, { [projects]: [named] });
    for (const id of [named, other]) save(projects, id, { [p.name]: 'secret' });
    expect(brief(await screen.news())).toEqual([[projects, [], [named]]]);
    save(projects, named, { [p.name]: 'secret still' });
    deleteRecords(site.store, all, { tableId: projects, ids: [other] });
    expect(await screen.news()).toEqual([]);
    save(projects, named, { [p.name]: 'One again' });
    expect(brief(await screen.news())).toEqual([[projects, [named], []]]);
    deleteRecords(site.store, all, { tableId: projects, ids: [named] });
    expect(brief(await screen.news())).toEqual([[projects, [], [named]]]);
    restoreRecords(site.store, all, { tableId: projects, ids: [named] });
    expect(brief(await screen.news())).toEqual([[projects, [named], []]]);
  });
  it('can read a name in another table, which brings no change of the record itself', async () => {
    const house = make(projects, { [p.name]: 'House' });
    const job = make(tasks, { [t.title]: 'Dig', [t.project]: [house] });
    rule.rows(ben.id, tasks, where(t.project, 'doesNotContain', 'castle'));
    // Ben can't even see the field that decides.
    rule.field(ben.id, t.project, 'hidden');
    const screen = await open(ben, { [tasks]: [job] });
    save(projects, house, { [p.name]: 'Mansion' });
    expect(await screen.news()).toEqual([]);
    save(projects, house, { [p.name]: 'Castle' });
    expect(brief(await screen.news())).toEqual([[tasks, [], [job]]]);
    save(projects, house, { [p.name]: 'House' });
    expect(brief(await screen.news())).toEqual([[tasks, [job], []]]);
  });
});

it('a record rule can read a name that a formula takes from a third table', async () => {
  const name = newId('field');
  const { db } = site.w;
  db.prepare("INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, 'Full name', 'formula', ?, 61, 't')").run(name, projects, JSON.stringify({ formula: `{${p.contract}} & ""`, result: 'text', timeZone: 'UTC' }));
  const naming = (id: Id<'field'>) => { db.prepare('UPDATE tables SET primary_field_id = ? WHERE id = ?').run(id, projects); site.store.memory.schemaChanged(baseId); };
  naming(name);
  try {
    const deal = make(contracts, { [c.title]: 'open' });
    const job = make(tasks, { [t.title]: 'Dig', [t.project]: [make(projects, { [p.contract]: [deal] })] });
    rule.rows(ben.id, tasks, where(t.project, 'doesNotContain', 'castle'));
    rule.field(ben.id, t.project, 'hidden');
    const screen = await open(ben, { [tasks]: [job] });
    save(contracts, deal, { [c.title]: 'castle' });
    expect(brief(await screen.news())).toEqual([[tasks, [], [job]]]);
    save(contracts, deal, { [c.title]: 'open again' });
    expect(brief(await screen.news())).toEqual([[tasks, [job], []]]);
  } finally { naming(p.name); }
});

describe('links to hidden records', () => {
  it('are left out, and changes of the hidden record are not noticeable', async () => {
    const [shown, hidden] = [make(tasks, { [t.title]: 'Dig' }), make(tasks, { [t.title]: 'secret' })];
    const house = make(projects, { [p.name]: 'House', [p.tasks]: [shown, hidden] });
    const screen = await open(ben, { [projects]: [house] });
    save(tasks, hidden, { [t.title]: 'secret 2', [t.notes]: 'x' });
    // The lookup of the project has a new value, so the project was saved. Everyone sees its new revision, but not why.
    const news = await screen.news();
    expect(changedIn(news, projects)).toMatchObject([{ id: house, fields: { [p.tasks]: [{ id: shown }], [look.titles]: [{ linkedRecordId: shown }] } }]);
    expect(screen.texts.join()).not.toMatch(new RegExp(`secret|${hidden}`));
    save(tasks, hidden, { [t.notes]: 'y' });
    expect(await screen.news()).toEqual([]);
  });
  it('do not tell of a new name of the hidden record where nothing else is saved', async () => {
    const hidden = make(projects, { [p.name]: 'secret' });
    const job = make(tasks, { [t.title]: 'Dig', [t.mentions]: [hidden] });
    const [bens, anns] = [await open(ben, { [tasks]: [job] }), await open(ann, { [tasks]: [job] })];
    save(projects, hidden, { [p.name]: 'secret 2' });
    expect(changedIn(await anns.news(), tasks)[0]?.fields[t.mentions]).toEqual([{ id: hidden, name: 'secret 2' }]);
    expect(await bens.news()).toEqual([]);
  });
  it('appear without a name when this person may not read it', async () => {
    rule.rows(ben.id, projects, where(p.budget, 'isEmpty'));
    rule.field(ben.id, p.name, 'hidden');
    const named = make(projects, { [p.name]: 'Quiet', [p.budget]: 1 });
    const job = make(tasks, { [t.title]: 'Dig', [t.mentions]: [named] });
    const screen = await open(ben, { [tasks]: [job] });
    save(projects, named, { [p.budget]: null });
    expect(changedIn(await screen.news(), tasks)[0]?.fields[t.mentions]).toMatchObject([{ id: named }]);
    expect(screen.texts.join()).not.toContain('Quiet');
  });
  it('are compared with the time before the first of several saves', async () => {
    rule.rows(ben.id, projects, where(p.budget, 'isEmpty'));
    const named = make(projects, { [p.name]: 'Named' });
    const job = make(tasks, { [t.title]: 'Dig', [t.mentions]: [named] });
    const screen = await open(ben, { [tasks]: [job] });
    for (const budget of [1, 2]) save(projects, named, { [p.budget]: budget });
    expect(changedIn(await screen.news(), tasks)[0]?.fields[t.mentions]).toBeNull();
    for (const budget of [null, 3]) save(projects, named, { [p.budget]: budget });
    expect(await screen.news()).toEqual([]);
  });
  it('appear and disappear with the linked record, also through a chain', async () => {
    rule.rows(ben.id, projects, where(p.budget, 'isEmpty'));
    const named = make(projects, { [p.name]: 'Named' });
    const job = make(tasks, { [t.title]: 'Dig', [t.mentions]: [named] });
    const house = make(projects, { [p.name]: 'House', [p.tasks]: [job] });
    const [bens, anns] = [await open(ben, { [tasks]: [job], [projects]: [house] }), await open(ann, { [tasks]: [job], [projects]: [house] })];
    // Only the budget changes. For Ann that is news about one record, for Ben about the two that show it.
    save(projects, named, { [p.budget]: 1 });
    expect(brief(await anns.news())).toEqual([[projects, [named], []]]);
    const gone = await bens.news();
    expect([changedIn(gone, tasks)[0]?.fields[t.mentions], changedIn(gone, projects).map(({ id, fields }) => [id, fields[look.mentions]])]).toEqual([null, [[house, null]]]);
    expect(bens.texts.join()).not.toContain(named);
    save(projects, named, { [p.budget]: 2 });
    expect(await bens.news()).toEqual([]);
    save(projects, named, { [p.budget]: null });
    const back = await bens.news();
    expect(changedIn(back, tasks)[0]?.fields[t.mentions]).toEqual([{ id: named, name: 'Named' }]);
    expect(changedIn(back, projects).map((record) => record.id).sort()).toEqual([house, named].sort());
  });
});

describe('changed rights', () => {
  it('count for the next message, also when nobody told the live part', async () => {
    const id = make(projects, { [p.name]: 'Roof', [p.budget]: 7 });
    const screen = await open(ben, { [projects]: [id] });
    rule.field(ben.id, p.budget, 'hidden');
    save(projects, id, { [p.budget]: 8888 });
    expect(await screen.news()).toEqual([{ type: 'access' }]);
    save(projects, id, { [p.budget]: 9999 });
    expect(changedIn(await screen.news(), projects)).toHaveLength(1);
    rule.role(ben.id, 'base', baseId, 'none');
    save(projects, id, { [p.name]: 'Hidden now' });
    save(projects, id, { [p.name]: 'Hidden still' });
    expect(await screen.news()).toEqual([{ type: 'access' }]);
    save(projects, id, { [p.name]: 'Nobody hears' });
    site.store.viewsChanged(baseId);
    expect(await screen.news()).toEqual([]);
    expect(screen.texts.join()).not.toMatch(/8888|9999|idden/);
  });
  it('of rows count too, in the table itself and in one that is only linked', async () => {
    const job = make(tasks, { [t.title]: 'Dig' });
    const [house, other] = [make(projects, { [p.name]: 'House', [p.tasks]: [job] }), make(projects, { [p.name]: 'Other' })];
    const screen = await open(ben, { [projects]: [house, other] });
    for (const tableId of [projects, tasks]) {
      rule.rows(ben.id, tableId, where(tableId === projects ? p.name : t.title, 'doesNotContain', 'nothing'));
      save(projects, other, { [p.name]: `After ${tableId === projects ? 1 : 2}` });
      expect(await screen.news()).toEqual([{ type: 'access' }]);
    }
    // No other table shows contracts here, so only the own rule can tell.
    const paper = make(contracts, { [c.title]: 'Paper' });
    const papers = await open(ben, { [contracts]: [paper] });
    rule.rows(ben.id, contracts, where(c.title, 'doesNotContain', 'secret'));
    save(contracts, paper, { [c.title]: 'secret' });
    expect(await papers.news()).toEqual([{ type: 'access' }]);
  });
  it('are told to everyone by accessChanged, and named records are judged anew', async () => {
    const id = make(projects, { [p.name]: 'Roof' });
    const screens = [await open(ben, { [projects]: [id] }), await Screen.open(site, ann)];
    screens[1]!.take();
    rule.rows(ben.id, projects, 'none');
    save(projects, id, { [p.name]: 'Attic' });
    site.live.accessChanged();
    for (const screen of screens) expect(await screen.news()).toEqual([{ type: 'access' }]);
    deleteRecords(site.store, all, { tableId: projects, ids: [id] });
    expect(await screens[0]!.news()).toEqual([]);
  });
  it('of a group count too, when a rule asks for the people in it', async () => {
    const group = newId('group');
    site.w.db.prepare("INSERT INTO groups (id, name, created_at) VALUES (?, ?, 't')").run(group, `G${count}`);
    site.w.db.prepare('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)').run(group, ben.id);
    rule.rows(ben.id, projects, { match: 'all', items: [{ fieldId: p.owner, operator: 'is', value: { actor: 'usersInMyGroups' } }] });
    const id = make(projects, { [p.name]: 'Roof', [p.owner]: ann.id });
    const screen = await open(ben, { [projects]: [] });
    site.w.db.prepare('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)').run(group, ann.id);
    save(projects, make(projects, {}), { [p.name]: 'Other' });
    expect(await screen.news()).toEqual([{ type: 'access' }]);
    save(projects, id, { [p.name]: 'Attic' });
    expect(brief(await screen.news())).toEqual([[projects, [id], []]]);
  });
});

it('viewing as someone else shows what that person sees, from the next message on', async () => {
  rule.role(ann.id, 'base', baseId, 'owner');
  site.w.allow(ann.id, 'access.manage', baseId);
  const [open1, hidden] = [make(projects, { [p.name]: 'Roof' }), make(projects, { [p.name]: 'secret' })];
  const screen = await open(ann, { [projects]: [open1, hidden] });
  site.w.db.prepare('UPDATE sessions SET view_as_user_id = ?, view_as_base_id = ? WHERE user_id = ?').run(ben.id, baseId, ann.id);
  save(projects, hidden, { [p.budget]: 1 });
  expect(await screen.news()).toEqual([{ type: 'access' }]);
  screen.texts.length = 0;
  for (const id of [open1, hidden]) save(projects, id, { [p.budget]: 2 });
  expect(brief(await screen.news())).toEqual([[projects, [open1], []]]);
  expect(screen.texts.join()).not.toMatch(new RegExp(`secret|${hidden}`));
  site.w.db.prepare('UPDATE sessions SET view_as_user_id = NULL, view_as_base_id = NULL WHERE user_id = ?').run(ann.id);
  save(projects, hidden, { [p.budget]: 3 });
  expect(await screen.news()).toEqual([{ type: 'access' }]);
  save(projects, hidden, { [p.budget]: 4 });
  expect(brief(await screen.news())).toEqual([[projects, [hidden], []]]);
  // Whoever may not view as others any more sees with their own eyes again.
  site.w.db.prepare('UPDATE sessions SET view_as_user_id = ?, view_as_base_id = ? WHERE user_id = ?').run(ben.id, baseId, ann.id);
  site.w.forbid(ann.id, 'access.manage', baseId);
  save(projects, hidden, { [p.budget]: 5 });
  expect(brief(await screen.news())).toEqual([[projects, [hidden], []]]);
});

it('a new record that nobody named comes with its first save', async () => {
  const screen = await open(ben, { [projects]: [] });
  const [{ id } = { id: 'recX' }] = createRecords(site.store, all, { tableId: projects, records: [{ fields: { [p.name]: 'New' } }, { fields: { [p.name]: 'secret' } }] }).records;
  expect(brief(await screen.news())).toEqual([[projects, [id], []]]);
});
