import { t } from '@toastable/shared';
import type { BaseDescription, DashboardItem, FieldDescription, Id, PageConfig, PageSource, PageSummary, PageType, TableDescription, ViewDescription } from '@toastable/shared';
import { newForm } from '../../../forms/build/questions.ts';
import { orderedFields } from '../../../grid/columns.ts';
import type { ListConfig } from '../../../table/viewConfig.ts';
import { settled } from '../draft/used.ts';
import type { ListItem } from '../draft/used.ts';
import { dateGroupFields, groupFields, sumFields } from './fitting.ts';

type Base = Pick<BaseDescription, 'timeZone' | 'tables'>;
type ListPage = Extract<PageConfig, { type: 'list' }>;
type Looks = Pick<ListPage, 'layout' | 'color'>;
const MOST_FIELDS = 500;
/** Beside each other on a dashboard more than this gets too narrow to read. */
const IN_AN_ITEM = 5;
const FILTERS_FIRST: readonly FieldDescription['type'][] = ['singleSelect', 'multiSelect', 'singleUser'];

const field = (fieldId: Id<'field'>, shown = true): PageSource['fields'][number] => ({ fieldId, editable: false, shown, linkChoices: null });
/** Nobody can change anything until whoever builds the page allows it. */
export const sourceOf = (tableId: Id<'table'>, fieldIds: readonly Id<'field'>[], more: Partial<PageSource> = {}): PageSource => (
  { tableId, filter: null, sort: [], fields: fieldIds.map((id) => field(id)), allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null, ...more });

const isListView = (view: ViewDescription): view is ViewDescription & { config: ListConfig } => view.config !== null && view.config.type !== 'form';
/** Views that a page can begin with, those for everybody first. */
export const viewsFor = (table: Pick<TableDescription, 'views'>): (ViewDescription & { config: ListConfig })[] => table.views.filter(isListView).toSorted((a,
  b) => Number(a.personal) - Number(b.personal));
function fieldsLike(table: Pick<TableDescription, 'fields' | 'primaryFieldId'>, view: { config: ListConfig } | null): Id<'field'>[] {
  return orderedFields(table, view?.config.fields ?? []).filter(({ field: { type }, hidden }) => !hidden && type !== 'button').slice(0, MOST_FIELDS).map(({ field: { id } }) => id);
}
const PLAIN_LOOKS: Looks = { layout: { as: 'grid', group: [], rowHeight: 'short' }, color: null };
function looksLike(config: ListConfig | undefined): Looks {
  switch (config?.type) {
    case undefined: return PLAIN_LOOKS;
    case 'grid': return { layout: { as: 'grid', group: config.group, rowHeight: config.rowHeight }, color: config.color };
    case 'kanban': return { layout: { as: 'kanban', stackFieldId: config.stackFieldId, coverFieldId: config.coverFieldId }, color: config.color };
    case 'gallery': return { layout: { as: 'gallery', coverFieldId: config.coverFieldId }, color: config.color };
    case 'calendar': case 'timeline': return { layout: { as: 'calendar', startFieldId: config.startFieldId, endFieldId: config.endFieldId }, color: config.color };
  }
}

/** For an extension its author says what is needed: `suggestUse` in `../../../extensions/choosing`. */
export type SuggestedType = Exclude<PageType, 'extension'>;
interface Wish { kind: SuggestedType; table: TableDescription | null; /** Whose fields, order, conditions and look it begins with. */ view: (ViewDescription & { config: ListConfig }) | null }
/** A page that is useful as it is. null: it needs a table. */
export function suggestPage({ kind, table, view }: Wish, name: string, base: Base, pages: readonly PageSummary[]): PageConfig | null {
  if (kind === 'overview') return { type: 'overview', description: '', text: '', pageIds: pages.slice(0, 60).map(({ id }) => id) };
  if (!table) return null;
  const config = view?.config;
  const fields = fieldsLike(table, view);
  switch (kind) {
    case 'list': return settled({
      type: 'list', description: '', source: sourceOf(table.id, fields, { filter: config?.filter ?? null, sort: config?.sort ?? [] }), ...looksLike(config), search: true, buttons: [],
      userFilters: table.fields.filter(({ id, type }) => FILTERS_FIRST.includes(type) && fields.includes(id)).slice(0, 3).map(({ id }) => id),
    });
    case 'record': return settled({ type: 'record', description: '', source: sourceOf(table.id, fields, { filter: config?.filter ?? null, sort: config?.sort ?? [] }), buttons: [] });
    case 'form': {
      const form = newForm(table);
      // For a link somebody has to say which records can be chosen, so it isn't asked by itself.
      return { type: 'form', description: '', tableId: table.id, ...form, title: name, fields: form.fields.filter(({ fieldId }) => table.fields.find(({ id }) => id === fieldId)?.type !== 'link') };
    }
    case 'dashboard': return settled({ type: 'dashboard', description: '', items: dashboardOf(table, base, fields) });
  }
}

const COUNT = { how: 'count', fieldId: null } as const;
/** How many, how much, by what, since when, and the records themselves: as far as the table has fields for it. */
function dashboardOf(table: TableDescription, base: Base, fields: readonly Id<'field'>[]): DashboardItem[] {
  const [amount] = sumFields(table, base);
  const [by] = groupFields(table, base).filter(({ type }) => type === 'singleSelect' || type === 'singleUser');
  const [date] = dateGroupFields(table, base);
  const measure = amount ? { how: 'sum', fieldId: amount.id } as const : COUNT;
  const what = amount?.name ?? table.name;
  const width = amount ? 6 : 12;
  const half = by && date ? 6 : 12;
  const inChart = (id: Id<'field'>): PageSource => sourceOf(table.id, [...new Set([...table.primaryFieldId ? [table.primaryFieldId] : [], id, ...amount ? [amount.id] : []])]);
  return [
    { kind: 'number', title: table.name, width, height: 'low', source: sourceOf(table.id, []), measure: COUNT },
    ...amount ? [{ kind: 'number', title: amount.name, width, height: 'low', source: sourceOf(table.id, []), measure }] satisfies DashboardItem[] : [],
    ...by ? [{ kind: 'chart', title: t('{table} by {field}', { table: table.name, field: by.name }), width: half, height: 'medium', source: inChart(by.id), measure: COUNT, shape: 'bar', groupBy: by.id, splitBy: null,
      interval: null, order: 'group' }] satisfies DashboardItem[] : [],
    ...date ? [{ kind: 'chart', title: t('{what} by month', { what }), width: half, height: 'medium', source: inChart(date.id), measure, shape: amount ? 'area' : 'bar', groupBy: date.id, splitBy: null,
      interval: 'month', order: 'group' }] satisfies DashboardItem[] : [],
    { ...newList(table, fields), width: 12 },
  ];
}
const newList = (table: TableDescription, fields: readonly Id<'field'>[]): ListItem => (
  { kind: 'list', title: table.name, width: 6, height: 'medium', source: sourceOf(table.id, fields.slice(0, IN_AN_ITEM)), ...PLAIN_LOOKS });

/** One more thing for a dashboard. It begins with something that can be drawn at once. null: this table has nothing for it. */
export function newItem(kind: DashboardItem['kind'], table: TableDescription | null, base: Base): DashboardItem | null {
  if (kind === 'text') return { kind, title: '', width: 6, height: 'low', text: t('Write something here.') };
  if (kind === 'button') return { kind, title: t('Open'), width: 3, height: 'low', pageId: null, address: '' };
  if (!table) return null;
  if (kind === 'number') return { kind, title: table.name, width: 3, height: 'low', source: sourceOf(table.id, []), measure: COUNT };
  if (kind === 'list') return newList(table, fieldsLike(table, viewsFor(table)[0] ?? null));
  const all = groupFields(table, base);
  const by = all.find(({ type }) => type === 'singleSelect' || type === 'singleUser') ?? dateGroupFields(table, base)[0] ?? all[0];
  if (!by) return null;
  const interval = dateGroupFields(table, base).includes(by) ? 'month' : null;
  const source = sourceOf(table.id, [...new Set([...table.primaryFieldId ? [table.primaryFieldId] : [], by.id])]);
  return { kind, title: interval ? t('{what} by month', { what: table.name }) : t('{table} by {field}', { table: table.name, field: by.name }), width: 6, height: 'medium', source, measure: COUNT, shape: 'bar', groupBy: by.id,
    splitBy: null, interval, order: 'group' };
}
