import type { Client } from './client.ts';
import type { Demo } from './demoData.ts';

/** Has nothing in the demo but a role on its interface. Invented, like everything here. */
export const GUEST = { email: 'cem@example.com', name: 'Cem Arslan', password: 'nine paper kites over hills' } as const;
interface DemoInterface {
  interfaceId: string; pages: Record<'welcome' | 'project' | 'projects' | 'board' | 'plan' | 'covers' | 'numbers' | 'request', string>; guestId: string;
  /** The records of the projects with these fields, for a page. */ source: (fields: Shown[], more?: object) => object;
  publish: (name: string, draft: object) => Promise<string>; /** As it was published, with something changed, and published again. */ change: (pageId: string, more: object) => Promise<void>;
}

type Shown = [name: string, how?: 'editable' | 'unseen'];
/** An interface with a page of every type, and somebody who can open nothing else. */
export async function addDemoInterface(ada: Client, guest: Client, demo: Demo, role: 'viewer' | 'commenter' | 'editor' = 'editor'): Promise<DemoInterface> {
  const inBase = `/bases/${demo.baseId}`;
  const id = (name: string): string => { const found = demo.fields.get(name); if (!found) throw new Error(`The demo has no field "${name}"`); return found; };
  const { id: interfaceId } = await ada.send('POST', `${inBase}/interfaces`, { name: 'Production desk', description: 'For everybody who works on a project with us.' });
  /** The guest has this interface only and no rule limits them. Here that is meant. */
  const publishAt = async (page: string, ifRevision: string): Promise<void> => {
    const { open } = await ada.send<{ open: { tableId: string }[] }>('POST', `${page}/publish/plan`, { ifRevision });
    await ada.send('POST', `${page}/publish`, { ifRevision, open: open.map(({ tableId }) => tableId) });
  };
  const publish = async (name: string, draft: object): Promise<string> => {
    const made = await ada.send<{ id: string; revision: string }>('POST', `${inBase}/interfaces/${interfaceId}/pages`, { name, draft });
    await publishAt(`${inBase}/interfaces/${interfaceId}/pages/${made.id}`, made.revision);
    return made.id;
  };
  const source = (fields: Shown[], more: object = {}) => ({
    tableId: demo.tables.projects.id, filter: null, sort: [], fields: fields.map(([name, how]) => ({ fieldId: id(name), editable: how === 'editable', ...(name === 'Client' && how === 'editable' ? { linkChoices: { match: 'all', items: [{ fieldId: demo.tables.clients.fieldIds[0], operator: 'contains', value: '&' }] } } : {}), ...(how === 'unseen' ? { shown: false } : {}) })),
    allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null, ...more,
  });
  const change = async (pageId: string, more: object): Promise<void> => {
    const page = `${inBase}/interfaces/${interfaceId}/pages/${pageId}`;
    const now = await ada.send<{ config: object }>('GET', `${page}/draft`);
    const { revision } = await ada.send<{ revision: string }>('PATCH', page, { draft: { ...now.config, ...more } });
    await publishAt(page, revision);
  };
  const count = { how: 'count', fieldId: null };
  const budget = { how: 'sum', fieldId: id('Budget') };
  // Of the clients only those with an "&" in their name can be chosen.
  const project = await publish('Project', {
    type: 'record', description: 'Everything about one project.', buttons: [],
    source: source([['Title', 'editable'], ['Status', 'editable'], ['Client', 'editable'], ['Budget'], ['Start', 'editable'], ['End', 'editable'], ['Approved', 'editable'], ['Tags', 'editable'], ['Notes', 'editable'], ['Files', 'editable']], { allowComments: true }),
  });
  const list = [['Title', 'editable'], ['Status', 'editable'], ['Client'], ['Start', 'editable'], ['End'], ['Tags'], ['Files']] satisfies Shown[];
  const projects = await publish('Projects', {
    type: 'list', description: 'All projects that **are not dropped**. Open one to see its notes and files.', userFilters: [id('Status'), id('Start'), id('Tags')], buttons: [],
    layout: { as: 'grid', group: [], rowHeight: 'short' }, color: { by: 'option', fieldId: id('Status') },
    source: source(list, { allowCreate: true, allowDelete: true, allowComments: true, detailPageId: project, sort: [{ fieldId: id('Title'), direction: 'asc' }], filter: { match: 'all', items: [{ fieldId: id('Status'), operator: 'isNot', value: await optionId(ada, demo, 'Dropped') }] } }),
  });
  const board = await publish('By status', { type: 'list', userFilters: [id('Tags')], buttons: [], layout: { as: 'kanban', stackFieldId: id('Status'), coverFieldId: null }, source: source(list, { detailPageId: project }) });
  const plan = await publish('Plan', { type: 'list', userFilters: [id('Status')], buttons: [], layout: { as: 'calendar', startFieldId: id('Start'), endFieldId: id('End') }, source: source(list, { detailPageId: project }) });
  const covers = await publish('Covers', { type: 'list', userFilters: [], buttons: [], layout: { as: 'gallery', coverFieldId: id('Files') }, source: source(list) });
  const numbers = await publish('Numbers', {
    type: 'dashboard', description: 'How the year is going.',
    items: [
      { kind: 'number', title: 'Projects', width: 3, height: 'low', source: source([['Title']]), measure: count },
      { kind: 'number', title: 'Budget', width: 3, height: 'low', source: source([['Budget', 'unseen']]), measure: budget },
      { kind: 'text', title: 'Good to know', width: 6, height: 'low', text: 'Budgets are **without tax**. Ask Ada if a number looks wrong.\n\n- Click a bar to see the projects behind it' },
      { kind: 'chart', title: 'Projects by status', width: 6, height: 'medium', source: source([['Title'], ['Status'], ['Start']]), measure: count, shape: 'bar', groupBy: id('Status'), splitBy: null, interval: null },
      { kind: 'chart', title: 'Budget by month', width: 6, height: 'medium', source: source([['Title'], ['Start'], ['Budget']]), measure: budget, shape: 'area', groupBy: id('Start'), splitBy: null, interval: 'month' },
      { kind: 'list', title: 'To plan', width: 12, height: 'medium', layout: { as: 'grid', group: [], rowHeight: 'short' }, source: source([['Title'], ['Start', 'editable'], ['Client']], { detailPageId: project }) },
    ],
  });
  const request = await publish('New project', { type: 'form', tableId: demo.tables.projects.id, ...formOf(id) });
  const welcome = await publish('Welcome', { type: 'overview', text: '# Good to have you here\n\nThis is where our **projects** are. Change what you know, and ask below a record if you don\'t.', pageIds: [projects, board, plan, numbers, request] });
  await ada.send('PATCH', `${inBase}/interfaces/${interfaceId}/pages/${welcome}`, { before: project });

  const { secret } = await ada.send<{ secret: string }>('POST', '/users/invites', { email: GUEST.email });
  await guest.send('POST', '/invites/accept', { secret, name: GUEST.name, password: GUEST.password });
  const { user } = await guest.send<{ user: { id: string } }>('GET', '/session');
  await ada.send('PUT', `${inBase}/access`, { principal: { type: 'user', id: user.id }, scope: { level: 'interface', id: interfaceId }, role });
  return { interfaceId, pages: { welcome, project, projects, board, plan, covers, numbers, request }, guestId: user.id, source, publish, change };
}
const formOf = (id: (name: string) => string) => ({
  title: 'Tell us about a new project', intro: 'It takes two minutes. **Ada** looks at it the same day.', thanks: 'Thank you. You will hear from us.',
  fields: [['Title', true], ['Start', false], ['Budget', false], ['Notes', false]].map(([name, required]) => ({ fieldId: id(String(name)), label: '', help: '', required, showIf: null, linkChoices: null })),
});
async function optionId(ada: Client, demo: Demo, name: string): Promise<string> {
  const base = await ada.send<{ tables: { fields: { name: string; options: { options?: { id: string; name: string }[] } }[] }[] }>('GET', `/bases/${demo.baseId}`);
  const found = base.tables.flatMap(({ fields }) => fields).find((field) => field.name === 'Status')?.options.options?.find((option) => option.name === name)?.id;
  if (!found) throw new Error(`There is no option "${name}"`);
  return found;
}
