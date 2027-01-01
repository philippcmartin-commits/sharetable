import { hasRecords, sourcesIn } from '@toastable/shared';
import type { FilterGroup, Id, PageButton, PageConfig, PageProblem } from '@toastable/shared';

type Path = PageProblem['path'];
interface PartField {
  fieldId: Id<'field'>; path: Path; /** Whoever uses the page can change it. For the fields of a form see `lackingForForm`. */ written: boolean; 
  /** In the linked table. */ linkChoices: FilterGroup | null; /** In the linked table too, beside the name. */ linkShows?: Id<'field'> | undefined;
}
/** One table as one part of a page uses it, and what the page allows there. */
export interface Part {
  path: Path; tableId: Id<'table'>; fields: PartField[]; /** On fields of this table. */ filters: { path: Path; filter: FilterGroup }[];
  create: boolean; update: boolean; delete: boolean; comment: boolean;
}

/** Where a source stands in the settings. */
const placeOf = ({ type }: PageConfig, item: number | null): Path => (item === null ? [] : [type === 'extension' ? 'sources' : 'items', item]);

/** Every place of a page that has to do with records. A form is one of them, although it only takes them in. */
export function partsOf(page: PageConfig): Part[] {
  if (page.type === 'form') {
    const fields = page.fields.map(({ fieldId, linkChoices, linkShows }, index) => ({ fieldId, path: ['fields', index], written: false, linkChoices, linkShows }));
    const filters = page.fields.flatMap(({ showIf }, index) => (showIf ? [{ path: ['fields', index, 'showIf'], filter: showIf }] : []));
    return [{ path: [], tableId: page.tableId, fields, filters, create: true, update: false, delete: false, comment: false }];
  }
  const buttons = buttonsOf(page);
  return sourcesIn(page).map(({ item, source }) => {
    const around = placeOf(page, item);
    const path = [...around, 'source'];
    const beside = page.type === 'dashboard' && item !== null ? page.items[item] : undefined;
    const looks = item === null ? page : beside && hasRecords(beside) ? beside : undefined;
    const rules = looks && 'color' in looks && looks.color?.by === 'conditions' ? looks.color.rules : [];
    // A button writes a field for everybody who may click it, so publishing it needs the same as a field that can be changed there.
    const isSet = new Set(buttons.flatMap(({ set = [] }) => set.map(({ fieldId }) => fieldId)));
    const fields = source.fields.map(({ fieldId, editable, linkChoices }, index) => ({ fieldId, path: [...path, 'fields', index], written: editable || isSet.has(fieldId), linkChoices }));
    return {
      path, tableId: source.tableId, fields, filters: [
        ...(source.filter ? [{ path: [...path, 'filter'], filter: source.filter }] : []),
        ...source.fields.flatMap(({ showIf }, index) => (showIf ? [{ path: [...path, 'fields', index, 'showIf'], filter: showIf }] : [])),
        ...buttons.flatMap(({ showIf }, index) => (showIf ? [{ path: ['buttons', index, 'showIf'], filter: showIf }] : [])),
        ...rules.map(({ filter }, index) => ({ path: [...around, 'color', 'rules', index, 'filter'], filter })),
      ],
      create: source.allowCreate, delete: source.allowDelete || buttons.some(({ removes }) => removes), comment: source.allowComments,
      // What starting an automation with a button in a table needs, too.
      update: fields.some((field) => field.written) || buttons.some(({ automationId }) => automationId),
    };
  });
}
/** Other pages that the page leads to. */
export function pagesNamed(page: PageConfig): { path: Path; pageId: Id<'page'> }[] {
  if (page.type === 'overview') return page.pageIds.map((pageId, index) => ({ path: ['pageIds', index], pageId }));
  const opened = buttonsOf(page).flatMap(({ pageId }, index) => (pageId ? [{ path: ['buttons', index, 'pageId'], pageId }] : []));
  const led = page.type === 'dashboard' ? page.items.flatMap((item, index) => (item.kind === 'button' && item.pageId ? [{ path: ['items', index, 'pageId'], pageId: item.pageId }] : [])) : [];
  return [...opened, ...led, ...sourcesIn(page).flatMap(({ item, source }) => (source.detailPageId ? [{ path: [...placeOf(page, item), 'source', 'detailPageId'], pageId: source.detailPageId }] : []))];
}
export const buttonsOf = (page: PageConfig): PageButton[] => ('buttons' in page ? page.buttons : []);
