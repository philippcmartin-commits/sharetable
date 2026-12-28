import { PARCEL_LIMITS, phrase } from '@sharetable/shared';
import type { Id, Parcel, ParcelTable } from '@sharetable/shared';
import type { Leftovers } from '../../data/moving/parcel/left.ts';
import { fieldKinds } from './fields/kinds.ts';
import { planFields } from './fields/plan.ts';
import type { PlannedField } from './fields/planned.ts';
import type { LineBreaks } from '../reading/lineBreaks.ts';
import { idFor } from './ids.ts';
import type { TableThere } from './schema.ts';
import { planViews } from './views.ts';

export interface PlannedTable { there: TableThere; id: Id<'table'>; fields: PlannedField[]; views: ParcelTable['views'] }

/** What becomes of the tables, before a single record is read. The dry run and the import use the same plan, so they can't say different things. */
export function planTables(tables: readonly TableThere[], timeZone: string, left: Leftovers): PlannedTable[] {
  const most = PARCEL_LIMITS.tables;
  if (tables.length > most) {
    left.add({ where: phrase('All tables', {}), what: 'other', how: 'missing', why: phrase('A base takes {most} tables', { most: String(most) }), count: tables.length - most, original: tables.slice(most).map((table) => table.name) });
  }
  const some = tables.slice(0, most);
  const planned = some.map((table) => {
    const fields = planFields({ table, tables: some, fieldKind: fieldKinds(table.fields), timeZone, left });
    return { there: table, id: idFor('table', table.id), fields, views: planViews(table, fields, left) };
  // A table without a single field is none of ours.
  }).filter((table) => { if (table.fields.length === 0) left.add({ where: table.there.name, what: 'other', how: 'missing', why: phrase('This table has no field that can be read') }); return table.fields.length > 0; });
  sayWhoMadeThem(planned, left);
  return planned;
}
function sayWhoMadeThem(tables: readonly PlannedTable[], left: Leftovers): void {
  const silent = tables.filter(({ fields }) => !fields.some(({ reads }) => reads.how === 'madeBy'));
  if (silent.length === 0) return;
  left.add({
    where: phrase('All tables', {}), what: 'person', how: 'missing', count: silent.length, original: silent.map(({ there }) => there.name),
    why: phrase('Airtable only says who made a record if the table has a field for that. In these tables the records count as made by nobody'),
  });
}

/** What is only known once all records of a table are read. */
interface Learned { /** How many records a link has at most, by field. */ mostLinks: ReadonlyMap<string, number>; breaks: LineBreaks; left: Leftovers }
/** The table as the parcel describes it. */
export function describedTable({ there, id, fields, views }: PlannedTable, records: number, learned?: Learned): ParcelTable {
  const settled = ({ there: { name }, field, reads }: PlannedField): PlannedField['field'] => {
    if (!learned) return field;
    if (reads.how === 'links' && reads.prefersOne && (learned.mostLinks.get(field.id) ?? 0) > 1) return { ...field, options: { ...field.options as object, single: false } };
    return learned.breaks.settle(field, `${there.name} / ${name}`, learned.left);
  };
  return {
    id, name: there.name.slice(0, 2000), description: there.description.slice(0, 20_000), primaryFieldId: idFor('field', there.primaryFieldId), nextNumber: null, records, views,
    fields: fields.map(settled),
  };
}
export const describedBase = (from: { id: string; name: string; readAt: string }, rest: Pick<Parcel, 'people' | 'tables' | 'automations' | 'left' | 'counted'> & { timeZone: string }): Parcel => ({
  format: 'sharetable-parcel', version: 1, from: { program: 'Airtable', id: from.id, readAt: from.readAt }, base: { name: from.name, timeZone: rest.timeZone }, // no text
  people: rest.people, tables: rest.tables, automations: rest.automations, interfaces: [], left: rest.left, counted: rest.counted,
});
