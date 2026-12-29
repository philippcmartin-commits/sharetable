import { sourcesIn } from '@toastable/shared';
import type { FilterGroup, Id, PageConfig, PageProblem } from '@toastable/shared';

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
  return sourcesIn(page).map(({ item, source }) => {
    const around = placeOf(page, item);
    const path = [...around, 'source'];
    const looks = item === null ? page : page.type === 'dashboard' ? page.items[item] : undefined;
    const rules = looks && 'color' in looks && looks.color?.by === 'conditions' ? looks.color.rules : [];
    const fields = source.fields.map(({ fieldId, editable, linkChoices }, index) => ({ fieldId, path: [...path, 'fields', index], written: editable, linkChoices }));
    return {
      path, tableId: source.tableId, fields, filters: [
        ...(source.filter ? [{ path: [...path, 'filter'], filter: source.filter }] : []),
        ...source.fields.flatMap(({ showIf }, index) => (showIf ? [{ path: [...path, 'fields', index, 'showIf'], filter: showIf }] : [])),
        ...rules.map(({ filter }, index) => ({ path: [...around, 'color', 'rules', index, 'filter'], filter })),
      ],
      create: source.allowCreate, delete: source.allowDelete, comment: source.allowComments,
      // What starting an automation with a button in a table needs, too.
      update: fields.some((field) => field.written) || buttonsOf(page).some(({ automationId }) => automationId),
    };
  });
}
/** Other pages that the page leads to. */
export function pagesNamed(page: PageConfig): { path: Path; pageId: Id<'page'> }[] {
  if (page.type === 'overview') return page.pageIds.map((pageId, index) => ({ path: ['pageIds', index], pageId }));
  const opened = buttonsOf(page).flatMap(({ pageId }, index) => (pageId ? [{ path: ['buttons', index, 'pageId'], pageId }] : []));
  return [...opened, ...sourcesIn(page).flatMap(({ item, source }) => (source.detailPageId ? [{ path: [...placeOf(page, item), 'source', 'detailPageId'], pageId: source.detailPageId }] : []))];
}
export const buttonsOf = (page: PageConfig): Extract<PageConfig, { type: 'list' }>['buttons'] => ('buttons' in page ? page.buttons : []);
