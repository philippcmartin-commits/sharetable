import type { FilterGroup, Id, PageDraft, PageView, RestoreAnswer } from '@sharetable/shared';
import { office } from '../automationApi/office.ts';
import { meant } from './meant.ts';

type FieldId = Id<'field'>;
type Shown = FieldId | { fieldId: FieldId; editable?: boolean; shown?: boolean; linkChoices?: FilterGroup | null };
export const when = (fieldId: FieldId, operator: string, value?: unknown) => ({ match: 'all', items: [{ fieldId, operator, ...(value === undefined ? {} : { value }) }] }) as FilterGroup;
export const source = (tableId: Id<'table'>, fields: Shown[], more: object = {}) => ({
  tableId, filter: null, sort: [], fields: fields.map((one) => (typeof one === 'string' ? { fieldId: one, editable: false } : { editable: false, ...one })),
  allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null, ...more,
});
export const list = (from: object, more: object = {}) => ({ type: 'list', source: from, layout: { as: 'grid', group: [], rowHeight: 'short' }, userFilters: [], buttons: [], ...more });
export const dashboard = (...items: object[]) => ({ type: 'dashboard', items: items.map((item) => ({ title: 'Item', width: 6, height: 'medium', ...item })) });
export const overview = (...pageIds: string[]) => ({ type: 'overview', text: '', pageIds });

/** The office with an interface. Ada owns everything; Guest has nothing but a role on the interface. */
export async function studio(more: Parameters<typeof office>[0] = {}) {
  const o = await office(more);
  const portal = (await o.must('ada', 'POST', `${o.inBase}/interfaces`, { name: 'Portal' })).id as Id<'interface'>;
  const all = `${o.inBase}/interfaces`;
  const inPortal = `${all}/${portal}`;
  const people = new Map<string, Id<'user'>>();
  const role = async (who: string, level: 'base' | 'table' | 'interface', id: string, given: string): Promise<void> => {
    await o.must('ada', 'PUT', `${o.inBase}/access`, { principal: { type: 'user', id: people.get(who) }, scope: { level, id }, role: given });
    await o.signIn(who);
  };
  const person = async (who: string, given: string | null): Promise<void> => { people.set(who, await o.person(who, given)); };
  await person('guest', null);
  await role('guest', 'interface', portal, 'viewer');
  // The guest has seen that they were given it, so that the number at the bell begins at 0.
  o.db.exec('UPDATE access_news SET read_at = at');
  const at = (id: string) => `${inPortal}/pages/${id}`;
  const draft = async (config: object, who = 'ada', name = 'Page'): Promise<PageDraft> => o.must(who, 'POST', `${inPortal}/pages`, { name, draft: config });
  const publish = (one: Pick<PageDraft, 'id' | 'revision'>, who = 'ada') => meant((more) => o.send(who, 'POST', `${at(one.id)}/publish`, { ifRevision: one.revision, ...more }));
  const restore = async (who: string, id: string): Promise<RestoreAnswer> => {
    const { status, body } = await meant((more) => o.send(who, 'POST', `${o.inBase}/trash/restore`, { id, ...more }));
    if (status !== 200) throw new Error(JSON.stringify(body));
    return body;
  };
  const field = async (tableId: string, name: string, type: string, options: object = {}): Promise<FieldId> => (await o.must('ada', 'POST', `${o.inBase}/tables/${tableId}/fields`, { name, type, options })).id;
  return {
    ...o, portal, all, inPortal, people, person, role, at, draft, publish, restore, field,
    /** Published by Ada. */
    async page(config: object, name = 'Page'): Promise<Id<'page'>> {
      const made = await draft(config, 'ada', name);
      const { status, body } = await publish(made);
      if (status !== 200) throw new Error(JSON.stringify(body));
      return made.id;
    },
    read: (id: string, who = 'guest'): Promise<PageView> => o.must(who, 'GET', at(id)),
    readDraft: (id: string, who = 'ada'): Promise<PageDraft> => o.must(who, 'GET', `${at(id)}/draft`),
    save: (id: string, config: object, who = 'ada', more: object = {}) => o.send(who, 'PATCH', at(id), { draft: config, ...more }),
    fieldRule: (who: string, fieldId: string, access: 'hidden' | 'readOnly') => o.must('ada', 'PUT', `${o.inBase}/field-rules`, { principal: { type: 'user', id: people.get(who) }, fieldId, access }),
    recordRule: (who: string, tableId: string, records: FilterGroup) => o.must('ada', 'PUT', `${o.inBase}/record-rules`, { principal: { type: 'user', id: people.get(who) }, tableId, records }),
    link: (from: string, to: string, name: string) => field(from, name, 'link', { tableId: to }),
    remove: (tableId: string, fieldId: string) => o.must('ada', 'DELETE', `${o.inBase}/tables/${tableId}/fields/${fieldId}`),
  };
}
export type Studio = Awaited<ReturnType<typeof studio>>;
