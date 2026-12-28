import { phrase } from '@sharetable/shared';
import type { Field, FieldDefault, Id, Parcel, ParcelField, ParcelTable } from '@sharetable/shared';
import { inTransaction } from '../../../db/open.ts';
import type { Database } from '../../../db/open.ts';
import type { BaseSchema } from '../../memory/schema.ts';
import { prepared } from '../../memory/statements.ts';
import { insertField, writeField } from '../../structure/fields.ts';
import { nextPosition } from '../../structure/request.ts';
import { Pace } from '../pace.ts';
import type { Leftovers } from '../parcel/left.ts';
import type { Renewal } from '../parcel/renew.ts';
import { arrivingDefaults } from './defaults.ts';
import { FreeNames, named } from './names.ts';
import { Settling } from './settleAll.ts';
import type { Candidate, DraftTable } from './settleAll.ts';

const LONGEST_DESCRIPTION = 5000;
/** A table of the parcel and what became of it. */
export interface ArrivingTable {
  there: ParcelTable; id: Id<'table'>; name: string;
  /** By the ID in the parcel. Only fields that arrived. */ fields: ReadonlyMap<string, { there: ParcelField; field: Field; /** Holds the last results as text. */ isText: boolean }>;
}
export interface Structure { schema: BaseSchema; tables: ArrivingTable[] }

type Drafts = { there: ParcelTable; table: DraftTable }[];
/** Tables and fields as they will be, in memory only. Everything that could be refused is refused here. */
export async function settleStructure(db: Database, base: { id: Id<'base'>; timeZone: string }, parcel: Parcel, renewal: Renewal, left: Leftovers): Promise<{ settling: Settling; drafts: Drafts; candidates: Candidate[] }> {
  const names = new FreeNames();
  const seen = new Set<string>();
  const once = (id: string, where: string, what: 'field' | 'other'): boolean => {
    if (seen.has(id)) { left.add({ where, what, how: 'missing', why: phrase('Something else in the parcel has the same ID') }); return false; }
    seen.add(id);
    return true;
  };
  const candidates: Candidate[] = [];
  const drafts: Drafts = [];
  for (const there of parcel.tables) {
    if (!once(there.id, there.name, 'other')) continue;
    // no text
    const table: DraftTable = { id: renewal.know('table', there.id), name: named(left, 'other', there.name, there.name, names.take(there.name, 'Table')), primaryFieldId: renewal.know('field', there.primaryFieldId), fields: [] };
    drafts.push({ there, table });
  }
  for (const { there, table } of drafts) {
    const fieldNames = new FreeNames();
    // The name of the primary field stays as it is, whatever else has the same one.
    const order = [...there.fields].sort((a, b) => Number(b.id === there.primaryFieldId) - Number(a.id === there.primaryFieldId));
    const called = new Map(order.map((field) => [field, fieldNames.take(field.name, 'Field')])); // no text
    for (const field of there.fields) {
      const where = `${table.name} / ${field.name}`;
      if (!once(field.id, where, 'field')) continue;
      if (field.description.length > LONGEST_DESCRIPTION) left.add({ where, what: 'field', how: 'changed', why: phrase('The description was too long and is cut'), original: field.description });
      renewal.know('field', field.id);
      for (const id of optionIds(field.options)) renewal.know('option', id);
      candidates.push({
        id: renewal.id('field', field.id), tableId: table.id, name: named(left, 'field', where, field.name, called.get(field) ?? 'Field'), description: field.description.slice(0, LONGEST_DESCRIPTION), // no text
        type: field.type, options: field.options, begins: field.default, hasResults: field.compare,
      });
    }
  }
  // Only now every ID is known.
  for (const one of candidates) one.options = renewal.inside(one.options);
  const settling = new Settling(db, base, drafts.map(({ table }) => table), left);
  await settling.all(candidates);
  return { settling, drafts, candidates };
}
export async function arriveStructure(db: Database, base: { id: Id<'base'>; timeZone: string }, parcel: Parcel, renewal: Renewal, left: Leftovers, now: string): Promise<Structure> {
  const { settling, drafts, candidates } = await settleStructure(db, base, parcel, renewal, left);
  const { schema, texts } = settling;
  const defaults = await arrivingDefaults(db, schema, candidates, renewal, left);
  await save(db, base.id, drafts, defaults, left, now);
  const tables = drafts.map(({ there, table }) => ({
    there, id: table.id, name: table.name,
    fields: new Map(there.fields.flatMap((field) => {
      const here = schema.fields.get(renewal.id('field', field.id));
      return here?.tableId === table.id ? [[field.id, { there: field, field: here, isText: texts.has(here.id) }] as const] : [];
    })),
  }));
  return { schema, tables };
}

const optionIds = (options: unknown): Id<'option'>[] => {
  const list = typeof options === 'object' && options !== null && 'options' in options ? options.options : null;
  return Array.isArray(list) ? list.flatMap((one: unknown) => (typeof one === 'object' && one !== null && 'id' in one && typeof one.id === 'string' && /^sel[A-Za-z0-9]{14}$/.test(one.id) ? [one.id as Id<'option'>] : [])) : [];
};

async function save(db: Database, baseId: Id<'base'>, drafts: Drafts, defaults: ReadonlyMap<Id<'field'>, FieldDefault>, left: Leftovers, now: string): Promise<void> {
  const pace = new Pace(20, 200);
  for (const { there, table } of drafts) {
    if (there.description.length > LONGEST_DESCRIPTION) left.add({ where: table.name, what: 'other', how: 'changed', why: phrase('The description was too long and is cut'), original: there.description });
    inTransaction(db, () => {
      prepared(db, 'INSERT INTO tables (id, base_id, name, description, primary_field_id, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(table.id, baseId, table.name, there.description.slice(0, LONGEST_DESCRIPTION), table.primaryFieldId, nextPosition(db, 'tables', baseId), now);
    });
    for (let at = 0; at < table.fields.length;) {
      at += await pace.piece((size) => {
        const some = table.fields.slice(at, at + size);
        inTransaction(db, () => { for (const field of some) insertField(db, field, now, defaults.get(field.id)); });
        return some.length;
      });
    }
  }
}

/** Conditions and formulas that name records, now that it is clear which ones exist. */
export function renewRecordsIn(db: Database, schema: BaseSchema, renewal: Renewal): void {
  if (!renewal.namesRecords) return;
  inTransaction(db, () => {
    for (const field of schema.fields.values()) {
      const options = JSON.stringify(field.options);
      if (options.includes('rec') && renewal.text(options) !== options) writeField(db, { ...field, options: renewal.inside(field.options) } as Field);
    }
  });
}
