import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { newId, ROUTES } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { createComment } from '../../src/data/comments/write.ts';
import { updateRecords } from '../../src/data/records/write.ts';
import { createField, createView, removeField, updateField } from '../../src/data/structure/index.ts';
import type { Builder } from '../../src/data/structure/index.ts';
import { contentSite } from '../handlers/contentSite.ts';
import type { ContentSite, Member } from '../handlers/contentSite.ts';
import { baseId, gate, p, t, tables, where } from '../records/fixture.ts';
import { Screen, brief, rules } from './screen.ts';

type TableId = Id<'table'>;
const { projects, tasks } = tables;
const all = gate();
const structure = { type: 'structure', baseId };
let site: ContentSite;
let ann: Member;
let ben: Member;
let rule: ReturnType<typeof rules>;
let count = 0;
beforeAll(async () => { site = await contentSite({ live: { delayMs: 25 } }); rule = rules(site); });
/** Ann builds. Ben is an Editor who can't open the tasks. */
beforeEach(async () => {
  count += 1;
  [ann, ben] = [await site.member(`Ann${count}`, 'owner'), await site.member(`Ben${count}`, 'editor')];
  rule.role(ben.id, 'table', tasks, 'none');
});
const context = () => ({ db: site.w.db, store: site.store, clock: () => site.w.accounts.clock().getTime() });
const builder = (): Builder => {
  const build = ['schema.manage', 'view.personal', 'view.manage', 'access.manage'] as const;
  const own = gate({ userId: ann.id, permissions: { [projects]: ['record.read', ...build], [tasks]: ['record.read', ...build] } });
  // Fields of this test are not in the fixture.
  const table = (tableId: TableId) => { const access = own.table(tableId); return { ...access, fields: new Map([...access.fields, ...site.w.db.prepare('SELECT id FROM fields WHERE table_id = ?').all(tableId).map(({ id }) => [id as Id<'field'>, 'editable'] as const)]) }; };
  return { gate: { ...own, table }, may: () => true, mayInTrash: () => true };
};
const field = (tableId: TableId, name: string): Id<'field'> => (createField(context(), builder(), { baseId, tableId }, { name: `${name}${count}`, description: '', type: 'text', options: {} } as never) as { id: Id<'field'> }).id;
const view = (tableId: TableId, personal: boolean) => { createView(context(), builder(), { baseId, tableId }, { name: `V${count}`, personal, config: { type: 'grid', filter: null, sort: [], fields: [], color: null, mayReveal: false, group: [], rowHeight: 'short' } } as never); };
const open = async (who: Member, ids: readonly string[] = []): Promise<Screen> => {
  const screen = await (await Screen.open(site, who)).watch({ [projects]: ids });
  screen.take();
  return screen;
};

describe('"structure" comes only to those for whom something is different', () => {
  it('not for a view of someone else, nor for what is in a closed table', async () => {
    const screens = [await open(ann), await open(ben)];
    const news = async () => [await screens[0]!.news(), await screens[1]!.news()];
    view(projects, true);
    expect(await news()).toEqual([[structure], []]);
    view(tasks, false);
    expect(await news()).toEqual([[structure], []]);
    field(tasks, 'Secret');
    expect(await news()).toEqual([[structure], []]);
    view(projects, false);
    expect(await news()).toEqual([[structure], [structure]]);
  });
  it('not for a hidden field, whatever happens to it', async () => {
    const id = field(projects, 'Hidden');
    rule.field(ben.id, id, 'hidden');
    const screen = await open(ben);
    updateField(context(), builder(), { baseId, tableId: projects, fieldId: id }, ROUTES.updateField.body.parse({ field: { name: `Other${count}` } }));
    expect(await screen.news()).toEqual([]);
    removeField(context(), builder(), { baseId, tableId: projects, fieldId: id });
    expect(await screen.news()).toEqual([]);
  });
  it('and whoever hears nothing of it still gets the records saved at the same time', async () => {
    const id = site.create(projects, { [p.name]: 'Roof' });
    const screens = [await open(ann, [id]), await open(ben, [id])];
    field(tasks, 'Secret');
    updateRecords(site.store, all, { tableId: projects, records: [{ id, fields: { [p.name]: 'Attic' } }] });
    expect(await screens[0]!.news()).toEqual([structure]);
    expect(brief(await screens[1]!.news())).toEqual([[projects, [id], []]]);
  });
  it('and for whom a rule reads the closed table in which values were converted', async () => {
    const other = await site.member(`Cai${count}`, 'editor');
    rule.role(other.id, 'table', tasks, 'none');
    rule.rows(other.id, projects, where(p.tasks, 'doesNotContain', 'secret'));
    site.create(tasks, { [t.notes]: '5' });
    const screens = [await open(ben), await open(other)];
    updateField(context(), builder(), { baseId, tableId: tasks, fieldId: t.notes }, ROUTES.updateField.body.parse({ field: { type: 'number', options: { precision: 0 } } }));
    expect([await screens[0]!.news(), await screens[1]!.news()]).toEqual([[], [structure]]);
  });
});

it('a field that a rule reads goes to the trash: other records are in sight, although the field was never seen', async () => {
  const id = field(projects, 'Judge');
  rule.field(ben.id, id, 'hidden');
  rule.rows(ben.id, projects, where(id, 'doesNotContain', 'secret'));
  const screen = await open(ben);
  removeField(context(), builder(), { baseId, tableId: projects, fieldId: id });
  expect(await screen.news()).toEqual([{ type: 'access' }]);
});

it('a comment is not lost when a field is added at the same time', async () => {
  const id = site.create(projects, { [p.name]: 'Roof' });
  const screen = await open(ben, [id]);
  const place = { tableId: projects, recordId: id };
  createComment(site.store, gate({ actor: { kind: 'user', userId: ann.id, sessionId: newId('session') }, userId: ann.id, permissions: { [projects]: ['record.read', 'comment.create'] } }), { ...place, text: 'Hello', replyTo: null });
  field(projects, 'New');
  expect(await screen.news()).toEqual([structure, { type: 'comments', ...place, count: 1 }]);
});
