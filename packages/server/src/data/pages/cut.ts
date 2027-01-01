import { fieldsInFilter, hasRecords, rowsOf } from '@toastable/shared';
import type { DashboardItem, Field, FilterGroup, Id, ItemWithRecords, PageButton, PageConfig, PageSource, TableAccess } from '@toastable/shared';
import { DECIDED_HERE, withoutHidden } from '../structure/describe.ts';
import { chartProblems, colorFits, layoutProblems, measureProblem } from './fits.ts';
import type { Look } from './fits.ts';

/** What a reader has of the places around records, and of the pages and automations that this one leads to. */
interface ReaderEyes {
  /** Through this page, at this place of it. */ access(item: number | null, tableId: Id<'table'>): TableAccess;
  field: Look['field'];
  isPublished(pageId: Id<'page'>): boolean;
  /** A click would start something, open an address, or write what still fits. */ works(page: Extract<PageConfig, { type: 'list' | 'record' }>, button: PageButton): boolean;
}
type List = Extract<PageConfig, { type: 'list' }>;
type Looks = Pick<List, 'layout' | 'color'>;
const PLAIN: List['layout'] = { as: 'grid', group: [], rowHeight: 'short' };
const isShown = ({ fields }: Pick<TableAccess, 'fields'>, id: Id<'field'>): boolean => (fields.get(id) ?? 'hidden') !== 'hidden';
/** Fields the page may work with for this person: those that it shows, and those that it only sorts, groups or measures by. */
const doorSees = (access: Pick<TableAccess, 'fields' | 'doorFields'>, id: Id<'field'>): boolean => isShown(access, id) || access.doorFields?.has(id) === true;

/** The settings of a published page, without anything about fields that this reader doesn't see. The server itself goes on using all of them. */
export function cutForReader(page: PageConfig, eyes: ReaderEyes): PageConfig {
  switch (page.type) {
    case 'overview': return { ...page, pageIds: page.pageIds.filter((id) => eyes.isPublished(id)) };
    // The form itself says what it asks (`readForm`). That it fills in more than that is nobody's business.
    case 'form': return { ...page, fields: [] };
    case 'record': case 'list': {
      const access = eyes.access(null, page.source.tableId);
      const buttons = access.permissions.has('record.read') ? page.buttons.filter((button) => isButtonOpen(button, page, access, eyes)).map(cutButton) : [];
      const common = { source: cutSource(page.source, access, eyes), buttons };
      return page.type === 'record' ? { ...page, ...common } : { ...page, ...common, ...cutLooks(page, access, eyes), userFilters: page.userFilters.filter((id) => isShown(access, id)) };
    }
    case 'dashboard': return { ...page, items: page.items.map((item, index) => cutItem(item, index, eyes)) };
    case 'extension': return cutExtension(page, eyes);
  }
}
function isButtonOpen(button: PageButton, page: Extract<PageConfig, { type: 'list' | 'record' }>, { doorActs }: TableAccess, eyes: ReaderEyes): boolean {
  const { pageId, set, removes, copiesLink } = button;
  if (pageId) return eyes.isPublished(pageId);
  if (set) return set.length > 0 && set.every(({ fieldId }) => doorActs?.writes.has(fieldId)) && eyes.works(page, button);
  return removes ? doorActs?.deletes === true : copiesLink === true || eyes.works(page, button);
}
/** Each record comes with its address and says which buttons it doesn't have. Nobody needs to know how that is worked out, or what a button writes. */
const cutButton = ({ showIf: _showIf, ...button }: PageButton): PageButton => ({ ...button, ...(button.address ? { address: { formula: '', timeZone: 'UTC' } } : {}), ...(button.set ? { set: [] } : {}) });
/** Each table keeps its place, because the place is part of every address. */
export function cutExtension<P extends Extract<PageConfig, { type: 'extension' }>>(page: P, eyes: Pick<ReaderEyes, 'access' | 'isPublished'>): P {
  return { ...page, sources: page.sources.map(({ key, source, fields }, index) => {
    const access = eyes.access(index, source.tableId);
    const seen = Object.entries(fields).map(([name, ids]) => [name, ids.filter((id) => isShown(access, id))] as const).filter(([, ids]) => ids.length > 0);
    return { key, source: cutSource(source, access, eyes), fields: Object.fromEntries(seen) };
  }) };
}

/** Each keeps its place, because the place is part of every address. What can't be shown is an empty text. */
function cutItem(item: DashboardItem, index: number, eyes: ReaderEyes): DashboardItem {
  const nothing: DashboardItem = { kind: 'text', title: item.title, width: item.width, height: item.height, text: '' };
  if (item.kind === 'button') return item.pageId === null || eyes.isPublished(item.pageId) ? item : { ...nothing, title: '' };
  if (!hasRecords(item)) return item;
  const access = eyes.access(index, item.source.tableId);
  if (!isItemOpen(item, access, eyes)) return nothing;
  const source = cutSource(item.source, access, eyes);
  return item.kind === 'list' ? { ...item, source, ...cutLooks(item, access, eyes) } : { ...item, source };
}
/** A chart needs its fields. One that a rule hides from this person is as good as gone; one that the page doesn't show may be measured. */
export function isItemOpen(item: ItemWithRecords, access: TableAccess, { field }: Pick<Look, 'field'>): boolean {
  if (!access.permissions.has('record.read')) return false;
  const look: Look = { field, seen: (id) => (doorSees(access, id) ? field(id) : undefined) };
  return item.kind === 'list' || (item.kind === 'number' ? measureProblem(item.measure, look) === null : chartProblems(item, look).length === 0);
}

function cutSource(source: PageSource, access: TableAccess, { isPublished, field = () => undefined }: Pick<ReaderEyes, 'isPublished'> & Partial<Pick<ReaderEyes, 'field'>>): PageSource {
  const { permissions } = access;
  return {
    tableId: source.tableId, filter: cutFilter(source.filter, access), sort: source.sort.filter(({ fieldId }) => isShown(access, fieldId)),
    fields: source.fields.filter(({ fieldId }) => isShown(access, fieldId)).map(({ fieldId, linkChoices, showIf }) => {
      const editable = access.fields.get(fieldId) === 'editable';
      // Which records are offered is worked out here. That there are any is all the app needs to know.
      return { fieldId, editable, shown: true, linkChoices: editable && linkChoices ? DECIDED_HERE : null, ...cutShowing(showIf, access, field) };
    }),
    ...rowsOf(source, (id) => isShown(access, id)),
    allowCreate: permissions.has('record.create'), allowDelete: permissions.has('record.delete'), allowComments: permissions.has('comment.create'),
    detailPageId: source.detailPageId && isPublished(source.detailPageId) ? source.detailPageId : null,
  };
}
/** With a field that this reader doesn't see, each record says whether the field is hidden. With one that is gone, nothing is. */
function cutShowing(showIf: FilterGroup | undefined, access: TableAccess, field: ReaderEyes['field']): { showIf?: FilterGroup } {
  const named = showIf ? [...fieldsInFilter(showIf)] : [];
  if (!showIf || !named.every((id) => field(id))) return {};
  return { showIf: named.every((id) => isShown(access, id)) ? showIf : DECIDED_HERE };
}
function cutFilter(filter: FilterGroup | null, access: TableAccess): FilterGroup | null {
  const left = withoutHidden(filter, (id) => isShown(access, id));
  return left && left.items.length > 0 ? left : null;
}
function cutLooks({ layout, color }: Looks, access: TableAccess, { field }: ReaderEyes): Looks {
  const look: Look = { field, seen: (id): Field | undefined => (isShown(access, id) ? field(id) : undefined) };
  const missing = new Set(layoutProblems(layout, look).map(({ path }) => path[0]));
  const colors = color?.by === 'conditions' ? { ...color, rules: color.rules.filter(({ filter }) => withoutHidden(filter, (id) => isShown(access, id)) === filter) } : colorFits(color, look) ? color : null;
  return { color: colors, layout: ((): List['layout'] => {
    switch (layout.as) {
      case 'grid': return { ...layout, group: layout.group.filter(({ fieldId }) => isShown(access, fieldId)) };
      // Without its stacks or dates it is only a list.
      case 'kanban': return missing.has('stackFieldId') ? PLAIN : missing.has('coverFieldId') ? { ...layout, coverFieldId: null } : layout;
      case 'calendar': return missing.has('startFieldId') ? PLAIN : missing.has('endFieldId') ? { ...layout, endFieldId: null } : layout;
      case 'gallery': return missing.has('coverFieldId') ? { ...layout, coverFieldId: null } : layout;
    }
  })() };
}

/** For builders everything is there. Only what is compared with a field that they can't see is taken out: "is empty" says nothing and never matches more. */
export function cutForBuilder(page: PageConfig, tells: (id: Id<'field'>) => boolean): PageConfig {
  const secret = (value: unknown): value is { fieldId: Id<'field'>; operator?: string; defaultValue?: unknown; to?: unknown } =>
    typeof value === 'object' && value !== null && 'fieldId' in value && ('operator' in value || 'defaultValue' in value || 'to' in value) && !tells(value.fieldId as Id<'field'>);
  return JSON.parse(JSON.stringify(page), (_key, value: unknown) => {
    if (!secret(value)) return value;
    const { defaultValue: _value, ...rest } = value;
    if ('to' in value) return { fieldId: value.fieldId, to: null };
    return 'operator' in value ? { fieldId: value.fieldId, operator: 'isEmpty' } : rest;
  }) as PageConfig;
}
