import type { BaseDescription, DashboardItem, FieldDescription, PageConfig, PageSource, TableDescription, ViewDescription } from '@sharetable/shared';

/** A base with two tables, invented. IDs are the names, so that a test can be read. */
export const field = (id: string, type: string, options: object = {}, access = 'editable'): FieldDescription => ({ id, name: id[0]?.toUpperCase() + id.slice(1), type, options, access,
  revision: '1' }) as unknown as FieldDescription;
export const view = (id: string, config: object, personal = false): ViewDescription => ({ id, name: id, personal, locked: false, revision: '1', state: 'complete', config: { filter: null, sort: [],
  fields: [], color: null, mayReveal: false, ...config } }) as unknown as ViewDescription;
const options = { options: [{ id: 'selNew', name: 'New', color: 'blue' }, { id: 'selDone', name: 'Done', color: 'green' }] };
export const jobs = {
  id: 'jobs', name: 'Jobs', description: '', permissions: [], primaryFieldId: 'title', fields: [
    field('title', 'text'), field('state', 'singleSelect', options), field('client', 'link', { tableId: 'clients', single: true }), field('nr', 'autonumber'), field('hours',
      'number', { precision: 1 }),
    field('budget', 'currency', { precision: 2, symbol: '€' }), field('due', 'date', { format: 'iso' }), field('notes', 'longText', { rich: false }), field('files', 'attachment'), field('go',
      'button', { label: 'Go', color: 'blue', automationId: null }),
  ], views: [view('mine', { type: 'gallery', coverFieldId: 'files' }, true), view('form', { type: 'form' }), view('board', { type: 'kanban', stackFieldId: 'state', coverFieldId: null,
    fields: [{ fieldId: 'notes', hidden: true }] })],
} as unknown as TableDescription;
export const clients = { id: 'clients', name: 'Clients', description: '', permissions: [], primaryFieldId: 'name', fields: [field('name', 'text')], views: [] } as unknown as TableDescription;
export const base = { id: 'app', name: 'Studio', workspaceId: 'wsp', timeZone: 'Europe/Berlin', permissions: [], tables: [jobs, clients] } as unknown as BaseDescription;

type Shown = string | { fieldId: string; editable?: boolean; shown?: boolean; linkChoices?: object | null };
export const source = (fields: Shown[], more: object = {}, tableId = 'jobs'): PageSource => ({
  tableId, filter: null, sort: [], allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null,
  fields: fields.map((one) => ({ editable: false, shown: true, linkChoices: null, ...(typeof one === 'string' ? { fieldId: one } : one) })), ...more,
}) as unknown as PageSource;
export const when = (fieldId: string, operator = 'isNotEmpty') => ({ match: 'all', items: [{ fieldId, operator }] });
export const listPage = (from: PageSource, more: object = {}): Extract<PageConfig, { type: 'list' }> => ({
  type: 'list', description: '', source: from, layout: { as: 'grid', group: [], rowHeight: 'short' }, color: null, search: true, userFilters: [], buttons: [],
    ...more }) as unknown as Extract<PageConfig, { type: 'list' }>;
export const number = (title: string, from: PageSource, fieldId: string | null = null): DashboardItem => ({ kind: 'number', title, width: 3, height: 'low', source: from,
  measure: { how: fieldId ? 'sum' : 'count', fieldId } }) as unknown as DashboardItem;
export const chart = (from: PageSource, more: object = {}): DashboardItem => ({ kind: 'chart', title: 'Chart', width: 6, height: 'medium', source: from, measure: { how: 'count', fieldId: null },
  shape: 'bar', groupBy: 'state', splitBy: null, interval: null, order: 'group', ...more }) as unknown as DashboardItem;
export const dashboard = (...items: DashboardItem[]): Extract<PageConfig, { type: 'dashboard' }> => ({ type: 'dashboard', description: '', items });
export const text = (title: string): DashboardItem => ({ kind: 'text', title, width: 6, height: 'low', text: 'Hello' });
export const shownIn = (config: PageConfig, item = 0): string => {
  const from = config.type === 'list' || config.type === 'record' ? config.source : config.type === 'dashboard' && config.items[item]?.kind !== 'text'
    ? (config.items[item] as { source: PageSource }).source : null;
  return from?.fields.map(({ fieldId, shown }) => (shown ? fieldId : `(${fieldId})`)).join(' ') ?? '';
};
