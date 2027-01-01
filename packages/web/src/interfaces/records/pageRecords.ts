import type { BaseDescription, FilterGroup, Id, PageConfig, PageSource, PageView, TableDescription, ViewDescription } from '@toastable/shared';
import { behindPage } from '../../api/door.ts';
import { buttonField } from '../../clicks/pageButtons.ts';
import { settle } from '../../state/homes.ts';
import { conditionsIn } from '../../table/viewConfig.ts';
import type { ListConfig } from '../../table/viewConfig.ts';

type ListPage = Extract<PageConfig, { type: 'list' }>;
export type Looks = Pick<ListPage, 'layout' | 'color'>;
type Buttons = ListPage['buttons'];
/** The records behind one place of a page, described like a table with one view of it. So everything that shows records in a base shows them here. */
export interface PageTable { base: BaseDescription; table: TableDescription; view: ViewDescription; config: ListConfig; /** Which fields stand beside each other in an open record. */ rows: PageSource['rows'] }
interface Wanted {
  page: Pick<PageView, 'id' | 'interfaceId' | 'baseId' | 'timeZone' | 'parts'> & { revision?: string }; isDraft: boolean; /** Place on a dashboard, else null. */ item: number | null;
  /** For screen readers, and to remember how somebody looks at it. */ name: string; source: PageSource; looks: Looks; buttons?: Buttons; /** What the reader has chosen on top of the page. */ own?: FilterGroup | null;
}
/** Low rows without groups. Nothing of the grid is asked for that a page didn't say. */
export const PLAIN: Looks = { layout: { as: 'grid', group: [], rowHeight: 'short' }, color: null };

function bothFilters(one: FilterGroup | null, other: FilterGroup | null): FilterGroup | null {
  if (!one || one.items.length === 0) return other;
  if (!other || other.items.length === 0) return one;
  const itemsOf = (filter: FilterGroup): FilterGroup['items'] => (filter.match === 'all' ? filter.items : [filter]);
  return { match: 'all', items: [...itemsOf(one), ...itemsOf(other)] };
}
/** null: this person gets nothing of it, for example because a rule closes the table. */
export function tableOnPage({ page, isDraft, item, name, source, looks: { layout, color }, buttons = [], own = null }: Wanted): PageTable | null {
  const part = page.parts.find((one) => one.item === item);
  if (!part) return null;
  const byId = new Map(part.table.fields.map((field) => [field.id, field]));
  // In the order of the page. Fields that are only measured or sorted by stay out, and so do those that are gone.
  const shown = source.fields.flatMap(({ fieldId, shown: isShown }) => { const field = byId.get(fieldId); return field && isShown ? [field] : []; });
  const isThere = (id: Id<'field'> | null): boolean => id !== null && shown.some((field) => field.id === id);
  const fields = [...shown, ...buttons.map((button) => buttonField(part.table.id, button))];
  // Records need a name on the screen, also if the page leaves out the field that names them.
  const primaryFieldId = isThere(part.table.primaryFieldId) ? part.table.primaryFieldId : shown.find(({ type }) => type !== 'attachment' && type !== 'button')?.id ?? null;
  const table: TableDescription = { ...part.table, fields, primaryFieldId };
  // A builder sees conditions on fields that aren't shown. The server uses them, but takes none of them from here.
  const filter = source.filter && conditionsIn(source.filter).every(({ fieldId }) => isThere(fieldId)) ? source.filter : null;
  const conditions = new Map(source.fields.map(({ fieldId, showIf }) => [fieldId, showIf]));
  const common = { filter, sort: source.sort, fields: fields.map(({ id }) => { const showIf = conditions.get(id); return { fieldId: id, hidden: false, ...(showIf ? { showIf } : {}) }; }), color, mayReveal: false };
  const saved: ListConfig = layout.as === 'grid' ? { type: 'grid', ...common, group: layout.group.filter(({ fieldId }) => isThere(fieldId)), rowHeight: layout.rowHeight }
    : layout.as === 'kanban' ? { type: 'kanban', ...common, stackFieldId: layout.stackFieldId, coverFieldId: layout.coverFieldId }
    : layout.as === 'calendar' ? { type: 'calendar', ...common, startFieldId: layout.startFieldId, endFieldId: layout.endFieldId }
    : { type: 'gallery', ...common, coverFieldId: layout.coverFieldId };
  const base: BaseDescription = {
    id: behindPage({ baseId: page.baseId, interfaceId: page.interfaceId, pageId: page.id, item, isDraft }), name: '', timeZone: page.timeZone, workspaceId: 'wsp', permissions: [], tables: [table],
  };
  // Editors and buttons only get a field, and find the door by it.
  settle(base);
  return {
    base, table, rows: source.rows, config: { ...saved, filter: bothFilters(filter, own) },
    // Another revision: the server finds or orders the records in another way now, though the same is asked. Locked, so whatever somebody does to the columns is for this visit only.
    view: { id: pageViewId(page.id, item), name, personal: false, locked: true, revision: page.revision ?? JSON.stringify([source.filter, source.sort]), state: 'complete', config: saved },
  };
}
export const mayChange = ({ table: { permissions } }: PageTable): boolean => permissions.some((one) => one === 'record.update' || one === 'record.create');
/** Stands where a view has its ID. `askFor` knows by it that the server takes order and filter from the page and not from a view. */
const pageViewId = (pageId: Id<'page'>, item: number | null): Id<'view'> => `${pageId}${item === null ? '' : ` ${item}`}` as unknown as Id<'view'>;
