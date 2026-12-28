import { phrase } from '@sharetable/shared';
import type { Id, ParcelTable, Said, ViewConfig } from '@sharetable/shared';
import type { Leftovers } from '../../data/moving/parcel/left.ts';
import type { BaserowView, ViewFields } from './assumptions.ts';
import type { PlannedTable } from './computed.ts';
import { fieldId, viewId } from './ids.ts';

type View = ParcelTable['views'][number];
/** What a view here takes. */
const [MOST_SORTS, MOST_GROUPS] = [10, 3];
const HEIGHTS: Readonly<Record<string, 'short' | 'medium' | 'tall'>> = { small: 'short', medium: 'medium', large: 'tall' };

/** A view with its order, its groups and its columns. Filters are only told, because one that means something slightly else would hide records without a word. */
export function planView(table: PlannedTable, view: BaserowView, look: ViewFields, left: Leftovers): View | null {
  const where = `${table.there.name} / ${view.name}`;
  const here = new Set(table.fields.map(({ there }) => there.id));
  const lose = (why: string): null => { left.add({ where, what: view.type === 'form' ? 'form' : 'view', how: 'missing', why, original: view }); return null; };
  const named = (id: number | null): `fld${string}` | null => (id !== null && here.has(id) ? fieldId(id) : null);
  /** Only said if the view comes along at all. */ const changes: { why: Said; original: unknown }[] = [];
  const changed = (why: Said, original: unknown): void => { changes.push({ why, original }); };
  const sorted = (list: BaserowView['sortings'], most: number, word: 'sorted' | 'grouped'): { fieldId: Id<'field'>; direction: 'asc' | 'desc' }[] => {
    const all = list ?? [];
    const found = all.flatMap(({ field, order }) => { const id = named(field); return id === null ? [] : [{ fieldId: id, direction: order === 'DESC' ? 'desc' as const : 'asc' as const }]; });
    if (found.length < all.length) changed(word === 'sorted' ? phrase('It was also sorted by a field that did not come along') : phrase('It was also grouped by a field that did not come along'), list);
    const numbers = { most, number: found.length };
    if (found.length > most) changed(word === 'sorted' ? phrase('It is only sorted by the first {most} of {number} fields', numbers) : phrase('It is only grouped by the first {most} of {number} fields', numbers), list);
    return found.slice(0, most);
  };

  const config = ((): ViewConfig | string => {
    // Those that the view says nothing about come last.
    const fields = table.fields.map(({ there: { id } }, at) => ({ id, at: look[id]?.order ?? at + 100_000, hidden: look[id]?.hidden ?? false, width: look[id]?.width ?? null }))
      .sort((a, b) => a.at - b.at)
      .map(({ id, hidden, width }) => ({ fieldId: fieldId(id), hidden, ...(width === null ? {} : { width: Math.min(2000, Math.max(40, Math.round(width))) }) }));
    const common = { filter: null, sort: sorted(view.sortings, MOST_SORTS, 'sorted'), fields, color: null, mayReveal: false };
    const hasGroups = view.type === 'grid' || view.type === 'timeline';
    const group = hasGroups ? sorted(view.group_bys, MOST_GROUPS, 'grouped') : [];
    if (!hasGroups && (view.group_bys ?? []).length > 0) changed(phrase('Its groups did not come along'), view.group_bys);
    const [stack, day, start, end, cover] = [view.single_select_field, view.date_field, view.start_date_field, view.end_date_field, view.card_cover_image_field].map(named);
    switch (view.type) {
      case 'grid': return { type: 'grid', ...common, group, rowHeight: HEIGHTS[view.row_height_size ?? ''] ?? 'short' };
      case 'gallery': return { type: 'gallery', ...common, coverFieldId: cover! };
      case 'kanban': return stack ? { type: 'kanban', ...common, stackFieldId: stack, coverFieldId: cover! } : phrase('It has no field for its columns');
      case 'calendar': return day ? { type: 'calendar', ...common, startFieldId: day, endFieldId: null } : phrase('It has no field for its days');
      case 'timeline': return start && end ? { type: 'timeline', ...common, group, startFieldId: start, endFieldId: end } : phrase('It has no fields for its days');
      case 'form': return phrase('Forms are not rebuilt. Make one here');
      default: return phrase('This kind of view is not known here');
    }
  })();
  if (typeof config === 'string') return lose(config);
  if ((view.decorations ?? []).length > 0) changed(phrase('The colours of its rows did not come along. Set them again'), view.decorations);
  const groups = view.filter_groups ?? [];
  if ((view.filters ?? []).length > 0 || groups.length > 0) {
    const why = view.filters_disabled ? phrase('Its filters were switched off there and did not come along') : phrase('It shows all records, because its filters did not come along. Set them again');
    changed(why, { filter_type: view.filter_type, filters: view.filters, ...(groups.length > 0 ? { filter_groups: groups } : {}) });
  }
  for (const { why, original } of changes) left.add({ where, what: 'view', how: 'changed', why, original });
  return { id: viewId(view.id), name: view.name, config, locked: false };
}
