import { newId, pageConfigSchema } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { source } from '../access/world.ts';
import { MARK } from './cast.ts';
import type { Send, Site, Things } from './cast.ts';

/** In cells and files that the page doesn't show. */
export const UNSEEN = 'Undercover';
type PageId = Id<'page'>;

/**
 * Interfaces and pages of every kind around the base, written directly. The open page shows the record "House" with three of its fields.
 * Everything else about the base stays unseen: notes, a second record, a second table.
 */
export async function addDoors({ db, t, send }: Pick<Site, 'db' | 't' | 'send'>) {
  const [note, other, tables] = [t.notesField as Id<'field'>, t.otherBase, (await send('boss', 'GET', `/bases/${t.base}`)).body.tables as { id: Id<'table'>; name: string }[]];
  const [table, name] = [t.table as Id<'table'>, t.nameField as Id<'field'>];
  const second = tables.find((one) => one.name.endsWith('Second table'))?.id ?? 'tblX';
  await send('boss', 'PATCH', `${t.inTable}/records`, { records: [{ id: t.record, fields: { [note]: `${UNSEEN} note` } }] });
  const attic = (await send('boss', 'POST', `${t.inTable}/records`, { records: [{ fields: { [name]: `${UNSEEN} Attic`, [note]: `${UNSEEN} note` } }] })).body.records[0].id as Id<'record'>;

  const all = [{ fieldId: name, editable: true }, { fieldId: t.filesField as Id<'field'>, editable: true }, { fieldId: t.button as Id<'field'>, editable: true }];
  const filter = { match: 'all' as const, items: [{ fieldId: name, operator: 'contains' as const, value: 'House' }] };
  const list = (more = {}) => ({ type: 'list', source: { ...source(table, { fields: all, filter, allow: true }), ...more }, layout: { as: 'grid', group: [], rowHeight: 'short' }, userFilters: [], buttons: [] });
  const count = (tableId: Id<'table'>) => ({ kind: 'number', title: 'How many', width: 3, height: 'low', source: source(tableId, { fields: [], filter: null }), measure: { how: 'count', fieldId: null } });
  const secondName = tables.find((one) => one.id === second) as unknown as { fields: { id: Id<'field'> }[] };

  const interfaceIn = (base: string, role: string | null, gone = false): Id<'interface'> => {
    const id = newId('interface');
    db.prepare("INSERT INTO interfaces (id, base_id, name, position, created_at, deleted_at) VALUES (?, ?, ?, 2, 't', ?)").run(id, base, `${UNSEEN} interface`, gone ? 't' : null);
    if (role) db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, 'user', ?, 'interface', ?, ?, 't')").run(newId('grant'), t.people.pageOnly, id, role);
    return id;
  };
  const page = (inside: string, published: object | null, { draft = published, gone = false }: { draft?: object | null; gone?: boolean } = {}): PageId => {
    // A page that can't be read is closed anyway, so by accident it would prove nothing.
    if (draft && Object.keys(draft).length > 1) pageConfigSchema.parse(draft);
    const id = newId('page');
    db.prepare("INSERT INTO pages (id, interface_id, name, position, draft, published, created_at, deleted_at) VALUES (?, ?, ?, 1, ?, ?, 't', ?)")
      .run(id, inside, `Page ${id}`, JSON.stringify(draft), published && JSON.stringify(published), gone ? 't' : null);
    return id;
  };
  const text = { kind: 'text', title: '', width: 12, height: 'low', text: 'Hello' };
  const open = page(t.portal, list());
  const dashboard = page(t.portal, { type: 'dashboard', items: [count(second), text, { kind: 'list', title: 'Some', width: 12, height: 'high', source: list().source, layout: { as: 'gallery', coverFieldId: null } }] });
  const board = page(t.portal, { type: 'extension', extensionId: t.extension, version: 1, settings: {}, sources: [
    { key: 'other', source: source(second, { fields: [], filter: null }), fields: {} }, { key: 'things', source: { ...source(table, { fields: [], filter }), fields: [{ fieldId: name, editable: true, shown: true }] }, fields: { name: [name] } }] });
  /** What nobody with a role on the interface alone can get anything through, each as the end of an address. */
  const closed: Record<string, string> = {
    'no page': '', 'a page that never was': `page=${newId('page')}`, 'no ID of a page': 'page=1', 'an interface instead of a page': `page=${t.portal}`,
    'the draft of the open page': `page=${open}&draft=1`, 'a part that a list does not have': `page=${open}&item=0`,
    'a page of an interface without a role': `page=${page(interfaceIn(t.base, null), list())}`,
    'a page of another base with the same table': `page=${page(interfaceIn(other, 'owner'), list())}`,
    'a page that is not published': `page=${page(t.portal, null, { draft: list() })}`, 'its draft': `page=${page(t.portal, null, { draft: list() })}&draft=1`,
    'a page in the trash': `page=${page(t.portal, list(), { gone: true })}`, 'a page of an interface in the trash': `page=${page(interfaceIn(t.base, 'owner', true), list())}`,
    'a page of another table': `page=${page(t.portal, { ...list(), source: source(second, { fields: [{ fieldId: secondName.fields[0]?.id ?? 'fldX' }] }) })}`,
    'a part of a dashboard for another table': `page=${dashboard}&item=0`, 'a part of a dashboard that is text': `page=${dashboard}&item=1`, 'a part that is not there': `page=${dashboard}&item=7`,
    'another table of an extension': `page=${board}&item=0`, 'a table that an extension does not have': `page=${board}&item=2`,
    'a page that cannot be read': `page=${page(t.portal, { type: 'list' })}`,
    'an overview': `page=${page(t.portal, { type: 'overview', text: '', pageIds: [open] })}`,
    'a form': `page=${page(t.portal, { type: 'form', tableId: table, title: '', intro: '', thanks: '', fields: [{ fieldId: name, required: false, showIf: null, linkChoices: null }] })}`,
  };
  return { open, dashboard, attic, second, closed, list, page, interfaceIn };
}
export type Doors = Awaited<ReturnType<typeof addDoors>>;

/** From now on this person has the role on the interface. */
export const roleOnPortal = (db: Site['db'], t: Things, role: string): void => { db.prepare("UPDATE role_grants SET role = ? WHERE scope_id = ? AND principal_id = ?").run(role, t.portal, t.people.pageOnly); };
/** Sends each request through a door. */
export const through = (send: Send, door: string): Send => (actor, method, path, body) => send(actor, method, `${path}?${door}`, body);
/** Names and values that no page here shows. */
export const NEVER = new RegExp(`${MARK} (?!House|Files|Go|Name)|${UNSEEN}`);
