import { hasRecords, rowsOf, t } from '@toastable/shared';
import type { DashboardItem, FilterGroup, Id, ItemWithRecords, PageConfig, PageSource } from '@toastable/shared';
import { conditionsIn } from '../../../table/viewConfig.ts';
import { fieldsReadIn } from './addressFields.ts';

type FieldId = Id<'field'>;
type ListPage = Extract<PageConfig, { type: 'list' }>;
export type ListItem = Extract<DashboardItem, { kind: 'list' }>;
/** A place of a page that shows records: the page itself, or an item of a dashboard. */
export type Part = Extract<PageConfig, { type: 'list' | 'record' }> | ItemWithRecords;

/** What a field is used for besides being shown. `seen`: the page shows it by that, so it has to be a field that is shown. */
interface Uses { seen: ReadonlyMap<FieldId, string>; unseen: ReadonlyMap<FieldId, string> }
/** They stand in sentences like "needed for the groups". */
export const USED_FOR = {
  groups: t('the groups'), stacks: t('the stacks'), cover: t('the picture on the cards'), calendar: t('the calendar'), conditions: t('the conditions'), order: t('the order'), colors: t('the colours'),
  readers: t('the filters for readers'), numbers: t('the numbers'), addresses: t('the address of a button'), showing: t('showing other fields'), written: t('what a button writes'), buttons: t('showing a button'),
} as const;

const inFilter = (filter: FilterGroup | null): FieldId[] => conditionsIn(filter).map(({ fieldId }) => fieldId);
function inColor(color: ListPage['color']): FieldId[] {
  if (!color) return [];
  return color.by === 'option' ? [color.fieldId] : color.rules.flatMap(({ filter }) => inFilter(filter));
}
function inLayout(layout: ListPage['layout']): [FieldId | null, string][] {
  switch (layout.as) {
    case 'grid': return layout.group.map(({ fieldId }) => [fieldId, USED_FOR.groups]);
    case 'kanban': return [[layout.stackFieldId, USED_FOR.stacks], [layout.coverFieldId, USED_FOR.cover]];
    case 'calendar': return [[layout.startFieldId, USED_FOR.calendar], [layout.endFieldId, USED_FOR.calendar]];
    case 'gallery': return [[layout.coverFieldId, USED_FOR.cover]];
  }
}
const firstOf = (uses: readonly (readonly [FieldId | null, string])[]): Map<FieldId, string> => {
  const found = new Map<FieldId, string>();
  for (const [id, what] of uses) if (id && !found.has(id)) found.set(id, what);
  return found;
};
export function usesOf(part: Part): Uses {
  const unseen: [FieldId | null, string][] = [...inFilter(part.source.filter).map((id): [FieldId, string] => [id, USED_FOR.conditions]), ...part.source.sort.map(({ fieldId }): [FieldId,
    string] => [fieldId, USED_FOR.order])];
  for (const { showIf } of part.source.fields) unseen.push(...inFilter(showIf ?? null).map((id): [FieldId, string] => [id, USED_FOR.showing]));
  const seen: [FieldId | null, string][] = [];
  if ('layout' in part) { seen.push(...inLayout(part.layout)); unseen.push(...inColor(part.color).map((id): [FieldId, string] => [id, USED_FOR.colors])); }
  if ('userFilters' in part) seen.push(...part.userFilters.map((id): [FieldId, string] => [id, USED_FOR.readers]));
  if ('buttons' in part) for (const { address } of part.buttons) if (address) unseen.push(...fieldsReadIn(part.source.tableId, address.formula).map((id): [FieldId, string] => [id, USED_FOR.addresses]));
  if ('buttons' in part) for (const { set = [], showIf } of part.buttons) {
    unseen.push(...set.map(({ fieldId }): [FieldId, string] => [fieldId, USED_FOR.written]), ...inFilter(showIf ?? null).map((id): [FieldId, string] => [id, USED_FOR.buttons]));
  }
  if ('measure' in part) unseen.push([part.measure.fieldId, USED_FOR.numbers]);
  if ('groupBy' in part) unseen.push([part.groupBy, USED_FOR.groups], [part.splitBy, USED_FOR.colors]);
  return { seen: firstOf(seen), unseen: firstOf(unseen) };
}

/** The list of fields with everything that is used, and without what was only there for a use that is gone. */
function settledSource(part: Part): PageSource {
  const { source } = part;
  const { seen, unseen } = usesOf(part);
  const listed = new Set(source.fields.map(({ fieldId }) => fieldId));
  const known = source.fields.flatMap((field) => (seen.has(field.fieldId) && !field.shown ? [{ ...field, shown: true }] : field.shown || unseen.has(field.fieldId) ? [field] : []));
  const added = [...seen.keys(), ...[...unseen.keys()].filter((id) => !seen.has(id))].filter((id) => !listed.has(id))
    .map((fieldId) => ({ fieldId, editable: false, shown: seen.has(fieldId), linkChoices: null }));
  const isSame = added.length === 0 && known.length === source.fields.length && known.every((field, index) => field === source.fields[index]);
  // What isn't shown has no place in an open record. When it is shown again it comes last, like everything new.
  const { rows, ...rest } = source;
  const placed = rowsOf(source, (id) => known.some(({ fieldId, shown }) => fieldId === id && shown));
  if (isSame && rows?.flat().length === placed.rows?.flat().length) return source;
  return { ...rest, ...placed, fields: [...known, ...added] };
}
const settledPart = <P extends Part>(part: P): P => { const source = settledSource(part); return source === part.source ? part : { ...part, source }; };
export function settled(config: PageConfig): PageConfig {
  if (config.type === 'list' || config.type === 'record') return settledPart(config);
  if (config.type !== 'dashboard') return config;
  const items = config.items.map((item) => (hasRecords(item) ? settledPart(item) : item));
  // The same object if nothing had to change, so that a key which moves nothing is no step of undo.
  return items.every((item, index) => item === config.items[index]) ? config : { ...config, items };
}

/** The part at this place. `item`: null for a page that is one part itself. */
export function partAt(config: PageConfig, item: number | null): Part | null {
  if (config.type === 'list' || config.type === 'record') return item === null ? config : null;
  const found = config.type === 'dashboard' && item !== null ? config.items[item] : undefined;
  return found && hasRecords(found) ? found : null;
}
/** With changes at this place. Nothing else can stand there than before. */
export function withPart(config: PageConfig, item: number | null, changes: object): PageConfig {
  if (config.type === 'dashboard' && item !== null) return { ...config, items: config.items.map((one, index) => (index === item ? { ...one, ...changes } as DashboardItem : one)) };
  return item === null ? { ...config, ...changes } as PageConfig : config;
}
/** Takes a field that is gone out of everything where that shows nothing more than before. A condition stays: without it there would be more records, and somebody has to decide that. */
export function withoutField<P extends Part>(part: P, id: FieldId): P {
  const next = { ...part, source: { ...part.source, fields: part.source.fields.filter(({ fieldId }) => fieldId !== id), sort: part.source.sort.filter(({ fieldId }) => fieldId !== id) } };
  if ('userFilters' in next) next.userFilters = next.userFilters.filter((one) => one !== id);
  if ('color' in next && next.color?.by === 'option' && next.color.fieldId === id) next.color = null;
  if ('layout' in next) {
    const { layout } = next;
    if (layout.as === 'grid') next.layout = { ...layout, group: layout.group.filter(({ fieldId }) => fieldId !== id) };
    if ((layout.as === 'kanban' || layout.as === 'gallery') && layout.coverFieldId === id) next.layout = { ...layout, coverFieldId: null };
    if (layout.as === 'calendar' && layout.endFieldId === id) next.layout = { ...layout, endFieldId: null };
  }
  if ('buttons' in next) next.buttons = next.buttons.map((one) => (one.set?.some(({ fieldId }) => fieldId === id) ? { ...one, set: one.set.filter(({ fieldId }) => fieldId !== id) } : one));
  if ('splitBy' in next && next.splitBy === id) next.splitBy = null;
  return next;
}
/** What `withoutField` can't decide: there has to be another field, or another condition. undefined: it can be taken out. */
export function stillUsing(part: Part, id: FieldId): string | undefined {
  const { seen, unseen } = usesOf(withoutField(part, id));
  return unseen.get(id) ?? seen.get(id);
}
