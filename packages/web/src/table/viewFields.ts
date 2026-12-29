import { isGroup } from '@toastable/shared';
import type { FilterGroup, Id, ViewConfig } from '@toastable/shared';
import { conditionsIn } from './viewConfig.ts';

type FieldId = Id<'field'>;
type Records = Exclude<ViewConfig, { type: 'form' }>;
/** Every field that decides what a view shows. Its columns don't count: without one of them the view still works. */
export function fieldsUsedIn(config: ViewConfig): Set<FieldId> {
  if (config.type === 'form') return new Set(config.fields.flatMap(({ fieldId, showIf }) => [fieldId, ...conditionsIn(showIf as FilterGroup | null).map((one) => one.fieldId)]));
  const { color } = config;
  const used: (FieldId | null)[] = [...conditionsIn(config.filter), ...config.sort, ...('group' in config ? config.group : [])].map(({ fieldId }) => fieldId);
  if (color?.by === 'option') used.push(color.fieldId);
  if (color?.by === 'conditions') used.push(...color.rules.flatMap(({ filter }) => conditionsIn(filter)).map(({ fieldId }) => fieldId));
  if (config.type === 'kanban') used.push(config.stackFieldId);
  if (config.type === 'kanban' || config.type === 'gallery') used.push(config.coverFieldId);
  if (config.type === 'calendar' || config.type === 'timeline') used.push(config.startFieldId, config.endFieldId);
  return new Set(used.filter((id) => id !== null));
}

/** One of its conditions would be about nothing. */
const withoutShowIf = ({ showIf: _showIf, ...column }: Records['fields'][number]): Records['fields'][number] => column;
function filterWithout(filter: FilterGroup | null, isThere: (id: FieldId) => boolean): FilterGroup | null {
  const items = (filter?.items ?? []).flatMap((item): FilterGroup['items'] => {
    if (!isGroup(item)) return isThere(item.fieldId) ? [item] : [];
    const inner = filterWithout(item, isThere);
    return inner ? [inner] : [];
  });
  return filter && items.length > 0 ? { match: filter.match, items } : null;
}
/**
 * The view without fields that are gone. The server refuses to save a view that still sorts or filters by a deleted field.
 * Only for views with the state "complete": in others a missing field can be one that this person doesn't see. What a board or a calendar can't do without stays.
 */
export function withoutGone<C extends ViewConfig>(config: C, fields: readonly { id: string }[]): C {
  const known = new Set(fields.map(({ id }) => id));
  const isThere = (id: FieldId): boolean => known.has(id);
  if (config.type === 'form') return { ...config, fields: config.fields.filter(({ fieldId }) => isThere(fieldId)) };
  const { color } = config;
  const colors = color?.by === 'option' ? (isThere(color.fieldId) ? color : null)
    : color ? { ...color, rules: color.rules.filter(({ filter }) => conditionsIn(filter).every(({ fieldId }) => isThere(fieldId))) } : null;
  const isWhole = [...fieldsUsedIn(config)].every(isThere);
  return {
    ...config, fields: config.fields.filter(({ fieldId }) => isThere(fieldId)).map((column) => (conditionsIn(column.showIf ?? null).every(({ fieldId }) => isThere(fieldId)) ? column : withoutShowIf(column))),
    ...(isWhole ? {} : { filter: filterWithout(config.filter, isThere), sort: config.sort.filter(({ fieldId }) => isThere(fieldId)), color: colors }),
    ...('group' in config ? { group: config.group.filter(({ fieldId }) => isThere(fieldId)) } : {}),
    ...('coverFieldId' in config && config.coverFieldId && !isThere(config.coverFieldId) ? { coverFieldId: null } : {}),
    ...(config.type === 'calendar' && config.endFieldId && !isThere(config.endFieldId) ? { endFieldId: null } : {}),
  };
}
