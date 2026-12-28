import type { Field, Id, StoredRecord } from '@sharetable/shared';
import { COMPUTED_TYPES } from '@sharetable/shared';
import { openReader } from '../../../db/open.ts';
import type { Database } from '../../../db/open.ts';
import { planOf } from '../../calculation/plan.ts';
import type { CellContext } from '../../cells/context.ts';
import { linkedTo } from '../../memory/linkRows.ts';
import { contextOf } from '../../memory/names.ts';
import { linkFieldsOf, loadSchema } from '../../memory/schema.ts';
import type { BaseSchema, TableSchema } from '../../memory/schema.ts';
import { loadRecord, loadSome } from '../../memory/tables.ts';

const MOST_KEPT = 5000;

/** One base as it was at one moment, for as long as reading it takes. Records come a few at a time, so a large table is never in memory as a whole. */
export class StillBase {
  readonly db: Database;
  readonly schema: BaseSchema;
  readonly context: CellContext;
  readonly #fieldIds: ReadonlyMap<Id<'table'>, ReadonlySet<string>>;
  /** Records that others show the name of. */ readonly #named = new Map<Id<'record'>, StoredRecord | undefined>();

  private constructor(db: Database, schema: BaseSchema) {
    this.db = db;
    this.schema = schema;
    this.#fieldIds = new Map([...schema.tables.values()].map((table) => [table.id, new Set(table.fields.map((field) => field.id))]));
    const reading = { db, schema, find: (id: Id<'record'>) => this.#find(id) } as { db: Database; schema: BaseSchema; find(id: Id<'record'>): StoredRecord | undefined; context: CellContext };
    this.context = reading.context = contextOf(reading);
  }
  /** `fromTrash`: tables that count as if they were still there. null: there is no such base. */
  static open(db: Database, baseId: Id<'base'>, fromTrash: readonly Id<'table'>[] = []): StillBase | null {
    const reader = openReader(db);
    const schema = loadSchema(reader, baseId, fromTrash);
    if (schema && !schema.isArriving) return new StillBase(reader, schema);
    reader.close();
    return null;
  }
  close(): void { this.db.close(); }

  #find(id: Id<'record'>): StoredRecord | undefined {
    if (this.#named.has(id)) return this.#named.get(id);
    if (this.#named.size >= MOST_KEPT) this.#named.clear();
    const record = loadRecord(this.db, (tableId) => this.#fieldIds.get(tableId) ?? new Set(), id);
    this.#named.set(id, record);
    return record;
  }
  /** The next records with their links, in the order of the table. */
  some(table: TableSchema, after: number, most: number): StoredRecord[] {
    const records = loadSome(this.db, table.id, this.#fieldIds.get(table.id) ?? new Set(), after, most);
    for (const field of linkFieldsOf(table)) for (const record of records) {
      const linked = linkedTo(this.db, field, record.id);
      if (linked.length > 0) record.cells[field.id] = linked;
    }
    return records;
  }
}

/** Results that are the same whenever and wherever they are worked out. What depends on the time, also through other fields, can't be compared later. */
export function comparableFields(schema: BaseSchema): ReadonlySet<Id<'field'>> {
  const { clock, graph } = planOf(schema);
  const moving = new Set<Id<'field'>>(clock.keys());
  // What is added during the loop is visited too.
  for (const id of moving) for (const { fieldId } of graph.neededBy.get(id) ?? []) moving.add(fieldId);
  return new Set([...schema.fields.values()].filter((field: Field) => COMPUTED_TYPES.has(field.type) && !moving.has(field.id)).map((field) => field.id));
}
