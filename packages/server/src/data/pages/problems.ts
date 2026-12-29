import { fieldsInFilter, isLeftOver, leavesOf, phrase, READ_ONLY_TYPES } from '@toastable/shared';
import type { FilterGroup, Id, PageConfig, PageProblem, Said } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import type { Unsaid } from '../../language/said.ts';
import { buttonState } from '../automations/clicks.ts';
import { compareNeeds, NONE_CHOSEN } from '../extensions/needs.ts';
import { usedVersion } from '../extensions/stored.ts';
import { canStandBeside, checkedCell } from '../forms/index.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { filterProblem } from '../structure/settle.ts';
import { addressProblem } from './addresses.ts';
import { chartProblems, colorFits, layoutProblems, measureProblem } from './fits.ts';
import type { Look } from './fits.ts';
import { pagesNamed, partsOf } from './parts.ts';
import type { Part } from './parts.ts';
import { readConfig, storedPages } from './stored.ts';

interface Around { db: Database; schema: BaseSchema; /** null: an extension in a base. */ interfaceId: Id<'interface'> | null; look: Look; opens(tableId: Id<'table'>): boolean }

/** What the page needs and doesn't have, or what doesn't fit together any more. Saving a draft with it works, publishing it doesn't. */
export function problemsOf(page: PageConfig, around: Around): Unsaid<PageProblem>[] {
  const parts = partsOf(page);
  return [...parts.flatMap((part) => inPart(part, around)), ...looks(page, around), ...leadsTo(page, around), ...buttons(page, around), ...questions(page, around), ...needs(page, around).problems];
}
/** What the extension on it could do besides, if it got more. */
export const hintsOf = (page: PageConfig, around: Around): Unsaid<PageProblem>[] => needs(page, around).hints;
function needs(page: PageConfig, { db, schema, look }: Around): ReturnType<typeof compareNeeds> {
  if (page.type !== 'extension') return { problems: [], hints: [] };
  const used = usedVersion(db, schema.id, page);
  return used ? compareNeeds(page, used.manifest, look.seen) : { problems: [NONE_CHOSEN], hints: [] };
}

function inPart({ path, tableId, fields, filters }: Part, { schema, look, opens }: Around): Unsaid<PageProblem>[] {
  if (!schema.tables.has(tableId) || !opens(tableId)) return [{ path: [...path, 'tableId'], message: phrase('This table was deleted, or you cannot see it') }];
  const own = (id: Id<'field'>) => { const field = look.seen(id); return field?.tableId === tableId ? field : undefined; };
  const inFilter = (at: PageProblem['path'], filter: FilterGroup, inside: Id<'table'>): Unsaid<PageProblem>[] => {
    // Not `filterProblem` for these: it speaks to somebody who is choosing the field at this moment.
    if ([...fieldsInFilter(filter)].some((id) => look.seen(id)?.tableId !== inside)) return [{ path: at, message: phrase('A condition uses a field that was deleted, or you cannot see it. Nothing matches it') }];
    const isOld = leavesOf(filter).some(({ fieldId, operator, value }) => { const field = look.seen(fieldId); return field && isLeftOver(field, operator, value, { field: look.seen }); });
    if (isOld) return [{ path: at, message: phrase('The value of a condition was made for another kind of field, or is gone. Choose it again') }];
    const message = filterProblem(filter, inside, look.seen);
    return message ? [{ path: at, message }] : [];
  };
  return [
    ...fields.flatMap(({ fieldId, path: at, linkChoices }): Unsaid<PageProblem>[] => {
      const field = own(fieldId);
      if (!field) return [{ path: at, message: phrase('This field was deleted, or you cannot see it') }];
      if (!linkChoices) return [];
      return field.type === 'link' ? inFilter([...at, 'linkChoices'], linkChoices, field.options.tableId) : [{ path: [...at, 'linkChoices'], message: phrase('Only a link field offers records') }];
    }),
    ...filters.flatMap(({ path: at, filter }) => inFilter(at, filter, tableId)),
  ];
}

function looks(page: PageConfig, { look }: Around): Unsaid<PageProblem>[] {
  const color = (one: Extract<PageConfig, { type: 'list' }>['color']): Unsaid<PageProblem>[] => (colorFits(one, look) ? [] : [{ path: ['color'], message: phrase('Colours need a single select field') }]);
  const inside = (path: PageProblem['path'], found: readonly Unsaid<PageProblem>[]): Unsaid<PageProblem>[] => found.map((one) => ({ path: [...path, ...one.path], message: one.message }));
  if (page.type === 'list') return [...inside(['layout'], layoutProblems(page.layout, look)), ...color(page.color)];
  if (page.type !== 'dashboard') return [];
  return page.items.flatMap((item, index) => inside(['items', index], ((): Unsaid<PageProblem>[] => {
    switch (item.kind) {
      case 'list': return [...inside(['layout'], layoutProblems(item.layout, look)), ...color(item.color)];
      case 'chart': return chartProblems(item, look);
      case 'number': { const problem = measureProblem(item.measure, look); return problem ? [problem] : []; }
      case 'text': return [];
    }
  })()));
}

function leadsTo(page: PageConfig, { db, interfaceId }: Around): Unsaid<PageProblem>[] {
  const named = pagesNamed(page);
  if (named.length === 0 || interfaceId === null) return [];
  const there = new Map(storedPages(db, interfaceId).map((one) => [one.id, one]));
  const tables = new Map(partsOf(page).map((part) => [part.path.join(), part.tableId]));
  return named.flatMap(({ path, pageId }): Unsaid<PageProblem>[] => {
    const other = there.get(pageId);
    if (!other) return [{ path, message: phrase('This page was deleted') }];
    if (page.type === 'overview') return [];
    const opened = readConfig(other.draft);
    // A button leads to a page of any kind, and to one for records with its own record.
    if (path[0] === 'buttons' && opened?.type !== 'record') return [];
    return opened?.type === 'record' && opened.source.tableId === tables.get(path[0] === 'buttons' ? 'source' : path.slice(0, -1).join()) ? [] : [{ path, message: phrase('This page does not show a record of the same table') }];
  });
}

function buttons(page: PageConfig, { db, schema, look }: Around): Unsaid<PageProblem>[] {
  if (page.type !== 'list' && page.type !== 'record') return [];
  const { tableId } = page.source;
  const seen = new Set<string>();
  return page.buttons.flatMap(({ id, automationId, address }, index): Unsaid<PageProblem>[] => {
    const isTwice = seen.has(id);
    seen.add(id);
    if (isTwice) return [{ path: ['buttons', index, 'id'], message: phrase('Two buttons have the same ID') }];
    if (address) { const wrong = addressProblem(page, address.formula, look.seen); return wrong ? [{ ...wrong, path: ['buttons', index, 'address', 'formula', ...wrong.path] }] : []; }
    return !automationId || buttonState(db, schema.id, tableId, automationId) !== 'none' ? []
      : [{ path: ['buttons', index, 'automationId'], message: phrase('This automation was deleted, or its published version does not begin with a button in this table') }];
  });
}

/** What nobody would ever be asked, or what could not be saved. */
function questions(page: PageConfig, { look }: Around): Unsaid<PageProblem>[] {
  if (page.type !== 'form') return [];
  if (!page.fields.some((field) => field.asked)) return [{ path: ['fields'], message: phrase('The form asks nothing') }];
  return page.fields.flatMap(({ fieldId, asked, linkChoices, linkShows, defaultValue }, index): Unsaid<PageProblem>[] => {
    const field = look.seen(fieldId);
    if (field?.tableId !== page.tableId) return [];
    const say = (message: Said): Unsaid<PageProblem>[] => [{ path: ['fields', index], message }];
    if (READ_ONLY_TYPES.has(field.type)) return say(phrase('Nobody can fill in this field, because it is worked out'));
    if (!asked) return field.type === 'attachment' || checkedCell(field, defaultValue) === undefined ? say(phrase('The value that the form fills in does not fit the field')) : [];
    if (field.type !== 'link') return [];
    if (!linkChoices) return say(phrase('Say which records can be chosen'));
    const shows = linkShows && look.seen(linkShows);
    return linkShows && (!shows || shows.tableId !== field.options.tableId || !canStandBeside(shows)) ? say(phrase('The field beside the name was deleted, or it can\'t stand there. Choose another one')) : [];
  });
}
