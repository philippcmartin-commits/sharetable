import { PARCEL_LIMITS, phrase } from '@sharetable/shared';
import type { FieldType, Id, ParcelTable } from '@sharetable/shared';
import type { Leftovers } from '../../data/moving/parcel/left.ts';
import type { PlannedField } from './fields/planned.ts';
import { idFor } from './ids.ts';
import type { TableThere, ViewThere } from './schema.ts';

type Views = ParcelTable['views'];
const STACKS: ReadonlySet<FieldType> = new Set(['singleSelect', 'singleUser', 'link']);
const DAYS: ReadonlySet<FieldType> = new Set(['date', 'dateTime']);

/** Airtable only gives the name and the kind of a view, and of a grid its columns. */
export function planViews(table: TableThere, fields: readonly PlannedField[], left: Leftovers): Views {
  const common = { filter: null, sort: [], color: null };
  /** The one field that it can only have been. */
  const only = (types: ReadonlySet<FieldType>): Id<'field'> | null => { const found = fields.filter(({ field }) => types.has(field.type)); return found.length === 1 ? found[0]!.field.id : null; };
  const columns = ({ visibleFieldIds }: ViewThere): { fieldId: Id<'field'>; hidden: boolean }[] => {
    if (!visibleFieldIds) return [];
    const here = new Set(fields.map(({ field }) => field.id));
    const visible = [...new Set(visibleFieldIds.map((id) => idFor('field', id)))].filter((id) => here.has(id));
    return [...visible.map((fieldId) => ({ fieldId, hidden: false })), ...[...here].filter((id) => !visible.includes(id)).map((fieldId) => ({ fieldId, hidden: true }))];
  };
  const views = table.views.slice(0, PARCEL_LIMITS.views).flatMap((view): Views => {
    const where = `${table.name} / ${view.name}`;
    if (view.type === 'form') { left.add({ where, what: 'form', how: 'missing', why: phrase('Airtable doesn’t give the questions of a form. Build it again') }); return []; }
    const made = (config: object): Views => [{ id: idFor('view', view.id), name: view.name.slice(0, 2000), locked: false, config: { ...common, fields: columns(view), ...config } }];
    const [stack, day] = [only(STACKS), only(DAYS)];
    if (view.type === 'kanban' && stack) return made({ type: 'kanban', stackFieldId: stack, coverFieldId: null });
    if (view.type === 'calendar' && day) return made({ type: 'calendar', startFieldId: day, endFieldId: null });
    if (view.type === 'gallery') return made({ type: 'gallery', coverFieldId: null });
    if (view.type !== 'grid') left.add({ where, what: 'view', how: 'changed', why: phrase('It is a grid now. It was of the kind “{kind}”, and Airtable doesn’t say which fields it used', { kind: view.type.slice(0, 40) }) });
    return made({ type: 'grid', group: [], rowHeight: 'short' });
  });
  if (views.length > 0) left.add({ where: table.name, what: 'view', how: 'changed', count: views.length, why: phrase('Airtable doesn’t give filters, sorting, groups and colours of views, so they show all records') });
  if (table.views.length > PARCEL_LIMITS.views) {
    left.add({ where: table.name, what: 'view', how: 'missing', why: phrase('A table takes {most} views', { most: String(PARCEL_LIMITS.views) }), count: table.views.length - PARCEL_LIMITS.views });
  }
  return views;
}
