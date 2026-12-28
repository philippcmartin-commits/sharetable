import type { Condition, FilterGroup, Group, Id, TableDescription, ViewConfig, ViewDescription } from '@sharetable/shared';
import { pageButtonIn } from '../clicks/pageButtons.ts';
import { isWritable } from '../fields/fieldTypes.ts';
import type { ListAsk } from './TableData.ts';

/** Every view but a form: they all show a list of records. */
export type ListConfig = Exclude<ViewConfig, { type: 'form' }>;
/** A filter as the server takes it: with `field` instead of `fieldId`. */
export type AskedFilter = Group<{ field: string; operator: Condition['operator']; value?: Condition['value'] }>;

export function conditionsIn(filter: FilterGroup | null): Condition[] {
  return filter ? filter.items.flatMap((item) => ('items' in item ? conditionsIn(item) : [item])) : [];
}
/** A filter of a view or a page, as the server takes it. */
export const askedFilter = (filter: FilterGroup): AskedFilter => named(filter) as AskedFilter;
const named = (filter: FilterGroup): unknown => ({ match: filter.match, items: filter.items.map((item) => { if ('items' in item) return named(item); const { fieldId, ...rest } = item; return { field: fieldId, ...rest }; }) });
/** A colour rule without conditions matches nothing. It keeps the number of the others. */
const NOTHING: FilterGroup = { match: 'all', items: [] };
const isSame = (one: unknown, other: unknown): boolean => JSON.stringify(one) === JSON.stringify(other);
export const groupOf = (config: ListConfig): { fieldId: Id<'field'>; direction: 'asc' | 'desc' }[] =>
  ('group' in config ? config.group : config.type === 'kanban' ? [{ fieldId: config.stackFieldId, direction: 'asc' }] : []);
/** Without an order of its own, what has dates follows its start. It is not among the deciding fields: a bar that was just dragged stays in its row. */
const sortOf = (config: ListConfig): ListConfig['sort'] =>
  ((config.type === 'calendar' || config.type === 'timeline') && config.sort.length === 0 ? [{ fieldId: config.startFieldId, direction: 'asc' }] : config.sort);
/** Records that meet both. */
export function bothOf(one: AskedFilter | undefined, other: AskedFilter): AskedFilter {
  const itemsOf = (filter: AskedFilter): AskedFilter['items'] => (filter.match === 'all' ? filter.items : [filter]);
  return one && one.items.length > 0 ? { match: 'all', items: [...itemsOf(one), ...itemsOf(other)] } : other;
}

/** Fields that the view needs besides its visible ones: for covers, stacks, dates and colours. */
function extraFields(config: ListConfig): (Id<'field'> | null)[] {
  const color = config.color?.by === 'option' ? [config.color.fieldId] : [];
  switch (config.type) {
    case 'grid': return color;
    case 'kanban': return [...color, config.stackFieldId, config.coverFieldId];
    case 'gallery': return [...color, config.coverFieldId];
    case 'calendar': case 'timeline': return [...color, config.startFieldId, config.endFieldId];
  }
}
/**
 * What to ask the server for. `saved`: the view as the server knows it. As long as the filter is the same it stays with the server, because
 * it can have conditions that this person can't see. On a page of an interface there is no view: the server filters and sorts by the page
 * whatever is asked, so only what the reader adds is sent.
 */
export function askFor(table: TableDescription, view: ViewDescription | null, config: ListConfig, visible: readonly Id<'field'>[], search: string): { ask: ListAsk; deciding: Set<string> } {
  const exists = new Set(table.fields.map((field) => field.id).filter((id) => pageButtonIn(id) === null));
  const isOnPage = view !== null && !view.id.startsWith('viw');
  const saved = view?.config && view.config.type !== 'form' ? view.config : null;
  const hasView = view !== null && saved !== null && isSame(saved.filter, config.filter);
  const order = (all: readonly { fieldId: Id<'field'>; direction: 'asc' | 'desc' }[]) => all.filter(({ fieldId }) => exists.has(fieldId)).map(({ fieldId, direction }) => ({ field: fieldId, direction }));
  const [sort, group] = [sortOf(config), groupOf(config)];
  // A field this person can't read stays in the view's own order, which only the server knows.
  const isWhole = (all: readonly { fieldId: Id<'field'> }[]) => all.every(({ fieldId }) => exists.has(fieldId));
  // On a page only a calendar without an order needs one of its own.
  const asksSort = isOnPage ? config.sort.length === 0 && sort.length > 0 : !hasView || isWhole(sort);
  const summaries = config.fields.flatMap(({ fieldId, summary }) => (summary && visible.includes(fieldId) ? [{ field: fieldId, kind: summary }] : []));
  const rules = config.color?.by === 'conditions' ? config.color.rules : [];
  const deciding = new Set<string>([...config.sort, ...groupOf(config), ...conditionsIn(config.filter), ...rules.flatMap(({ filter }) => conditionsIn(filter))].map(({ fieldId }) => fieldId));
  const fields = [...new Set([...visible, ...extraFields(config), ...(search ? [] : deciding)])].filter((id): id is Id<'field'> => id !== null && exists.has(id as Id<'field'>));
  for (const { field } of summaries) deciding.add(field);
  return {
    deciding,
    ask: {
      ...(hasView ? (isOnPage ? {} : { viewId: view.id }) : config.filter && config.filter.items.length > 0 ? { filter: askedFilter(config.filter) } : {}),
      ...(search ? { search } : {}),
      ...(asksSort ? { sort: order(sort) } : {}), ...(!hasView || isWhole(group) ? { group: order(group) } : {}),
      ...(hasView && !isOnPage && isSame(saved?.color, config.color) ? {} : rules.length > 0 ? { colors: rules.map(({ filter }) => askedFilter(isWhole(conditionsIn(filter)) ? filter : NOTHING)) }
        : hasView && !isOnPage ? { colors: [] } : {}),
      fields, summaries,
    },
  };
}
/** Values for a new record, so that it lands where it was made: in this group, and inside the filter where that is simple. null: it has to be empty there, whatever the field begins with otherwise. */
type Given = { fieldId: Id<'field'>; value: unknown };
export function defaultsFor(table: TableDescription, config: ListConfig, group: readonly Given[] = []): Record<string, unknown> {
  const filter = config.filter?.match === 'all' ? config.filter.items.flatMap((item): Given[] => ('items' in item ? [] : item.operator === 'isEmpty' ? [{ fieldId: item.fieldId, value: null }]
    : item.operator === 'is' && item.value !== null ? [{ fieldId: item.fieldId, value: item.value }] : [])) : [];
  const canWrite = new Map(table.fields.filter(isWritable).map((field) => [field.id, field]));
  return Object.fromEntries([...filter, ...group].flatMap(({ fieldId, value }) => {
    const field = canWrite.get(fieldId);
    const isPlain = value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || (typeof value === 'object' && !('actor' in value) && !('expr' in value));
    if (!field || !isPlain) return [];
    return [[fieldId, field.type === 'multiSelect' && value !== null && !Array.isArray(value) ? [value] : value]];
  }));
}
