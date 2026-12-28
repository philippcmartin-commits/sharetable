import type { Field, Id, StoredCell, StoredRecord } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { linkCells, sideOf } from './linkRows.ts';
import { linkFieldsOf, loadSchema, shapeOf } from './schema.ts';
import type { BaseSchema, TableSchema } from './schema.ts';
import { prepared } from './statements.ts';
import { loadTable, loadingTable } from './tables.ts';

interface Kept { readonly baseId: Id<'base'>; shape: ReturnType<typeof shapeOf>; readonly records: Map<Id<'record'>, StoredRecord>; holders: number }
/** `loaded`: it was not in memory before. */ interface Taken { kept: Kept; loaded: boolean }
/** What a finished transaction hands over. `record: null` means it is in the trash now. */
interface CommittedRecord { tableId: Id<'table'>; id: Id<'record'>; record: StoredRecord | null }
/** What a change of tables and fields did to cells. */
export interface Rewrites {
  /** Tables in which cells were written past the memory. */ readonly tables: readonly Id<'table'>[];
  /** Fields that were just made and have no value in any record yet. */ readonly blank: ReadonlySet<Id<'field'>>;
  /** Fields that came with all their values. The records in memory get these, so that a large table needn't be read again. */ readonly arrived?: Arrived;
}
/** By record. Links and fields of a new table have none here: links are read from their rows, and a new table is read when somebody opens it. */
export type Arrived = ReadonlyMap<Id<'field'>, ReadonlyMap<Id<'record'>, StoredCell>>;
const NOTHING: Rewrites = { tables: [], blank: new Set() };

/** Whether the records are still those of the database, apart from cells of fields that are gone. A field that comes back from the trash is not blank. */
const isRight = (kept: Kept, table: TableSchema, { tables, blank }: Rewrites): boolean =>
  !tables.includes(table.id) && [...shapeOf(table)].every(([id, shape]) => (kept.shape.has(id) ? kept.shape.get(id) === shape : blank.has(id)));
/** The same, but fields that arrived are only missing. */
const isRightBut = (kept: Kept, table: TableSchema, { tables, blank, arrived = new Map() }: Rewrites): boolean => isRight(kept, table, { tables, blank: new Set([...blank, ...arrived.keys()]) });
/** Puts the values of fields that arrived into the records in memory. Both sides of a link are read once. */
class Arriving {
  readonly #db: Database;
  readonly #fields: Arrived;
  readonly #links = new Map<Id<'field'>, ReturnType<typeof linkCells>>();
  constructor(db: Database, fields: Arrived) { this.#db = db; this.#fields = fields; }
  into({ shape, records }: Kept, table: TableSchema): void {
    for (const field of table.fields) {
      if (shape.has(field.id) || !this.#fields.has(field.id)) continue;
      for (const [id, cell] of this.#cells(field)) { const record = records.get(id); if (record) records.set(id, { ...record, cells: { ...record.cells, [field.id]: cell } }); }
    }
  }
  #cells(field: Field): Iterable<[Id<'record'>, StoredCell]> {
    if (field.type !== 'link') return this.#fields.get(field.id) ?? [];
    const { owner } = sideOf(field);
    let cells = this.#links.get(owner);
    if (!cells) this.#links.set(owner, cells = linkCells(this.#db, field));
    return cells(field);
  }
}
/** The records without cells of fields that the table doesn't have any more. */
function dropCells({ shape, records }: Kept, table: TableSchema): void {
  const gone = [...shape.keys()].filter((id) => !table.fields.some((field) => field.id === id));
  if (gone.length === 0) return;
  for (const [id, record] of records) {
    let { cells } = record;
    for (const one of gone) { const { [one]: cell, ...others } = cells; if (cell !== undefined) cells = others; }
    if (cells !== record.cells) records.set(id, { ...record, cells });
  }
}

/**
 * Bases and tables in use. A table is read from the database when someone first asks for it.
 * Records are replaced, never changed in place, so a record someone holds stays as it was.
 */
export class Memory {
  readonly #db: Database;
  readonly #maxRecords: number;
  /** It builds a base that nobody else may see yet. */ readonly isArriving: boolean;
  readonly #schemas = new Map<Id<'base'>, BaseSchema>();
  /** Longest unused first. */ readonly #tables = new Map<Id<'table'>, Kept>();
  /** Tables that `ready` is reading. Whoever needs one at once or changes it takes it out, and then `ready` gives up. */ readonly #loading = new Map<Id<'table'>, Promise<void>>();

  /**
   * Above `maxRecords`, tables that nobody holds are dropped, the longest unused first. `arriving`: for whoever builds a base that nobody
   * else may see yet. Everybody else gets the same answer for it as for none.
   */
  constructor(db: Database, maxRecords: number, arriving = false) { this.#db = db; this.#maxRecords = maxRecords; this.isArriving = arriving; }

  schema(baseId: Id<'base'>): BaseSchema | null {
    const known = this.#schemas.get(baseId);
    if (known) return known;
    const loaded = loadSchema(this.#db, baseId);
    if (loaded?.isArriving && !this.isArriving) return null;
    if (loaded) this.#schemas.set(baseId, loaded);
    return loaded;
  }
  baseOf(tableId: Id<'table'>): Id<'base'> | null {
    return (prepared(this.#db, 'SELECT base_id FROM tables WHERE id = ? AND deleted_at IS NULL').get(tableId)?.['base_id'] ?? null) as Id<'base'> | null;
  }
  /** Reads this table and those it links to with breaks, so that the first look at a large one doesn't stop everybody else. Without it they are read in one go. */
  async ready(tableId: Id<'table'>): Promise<void> {
    const baseId = this.baseOf(tableId);
    const table = baseId && this.schema(baseId)?.tables.get(tableId);
    if (!table) return;
    for (const id of new Set([tableId, ...linkFieldsOf(table).map((field) => field.options.tableId)])) {
      if (this.#tables.has(id)) continue;
      let loading = this.#loading.get(id);
      if (!loading) this.#loading.set(id, loading = this.#load(baseId, id));
      await loading;
    }
  }
  /** Tables read through a hold stay in memory until it is released. null: no such base. */
  hold(baseId: Id<'base'>): Hold | null {
    const schema = this.schema(baseId);
    return schema && new Hold(schema, (tableId) => this.#take(baseId, tableId), (tables, failed) => this.#giveBack(tables, failed));
  }
  /**
   * The base as an open transaction shows it that changed tables and fields. What it reads anew stays out of this memory.
   * Tables whose records are the same as before are taken from here, because reading a large one takes long.
   */
  inside(baseId: Id<'base'>, rewrites = NOTHING): Hold | null {
    const own = new Memory(this.#db, Infinity, this.isArriving);
    for (const [id, kept] of this.#tables) {
      const table = kept.baseId === baseId ? own.schema(baseId)?.tables.get(id) : undefined;
      if (table && isRight(kept, table, rewrites)) own.#tables.set(id, { baseId, shape: shapeOf(table), records: kept.records, holders: 0 });
    }
    return own.hold(baseId);
  }
  /**
   * Call after the COMMIT of every change to tables or fields. Tables with other fields than before are read again, except for blank ones.
   * `changes`: what was worked out on top of `inside` with the same rewrites.
   */
  schemaChanged(baseId: Id<'base'>, rewrites = NOTHING, changes: readonly CommittedRecord[] = []): void {
    this.#schemas.delete(baseId);
    this.#loading.clear();
    const schema = this.schema(baseId);
    for (const [id, kept] of this.#tables) {
      if (kept.baseId !== baseId) continue;
      const table = schema?.tables.get(id);
      if (!table || !isRightBut(kept, table, rewrites)) this.#tables.delete(id);
    }
    if (!schema) return;
    this.commit(schema, changes);
    const arriving = new Arriving(this.#db, rewrites.arrived ?? new Map());
    for (const [id, kept] of this.#tables) {
      const table = schema.tables.get(id);
      if (!table) continue;
      dropCells(kept, table);
      arriving.into(kept, table);
      kept.shape = shapeOf(table);
    }
  }
  /** Only after COMMIT. Nothing here can fail. */
  commit(schema: BaseSchema, changes: readonly CommittedRecord[]): void {
    this.#schemas.set(schema.id, schema);
    for (const { tableId, id, record } of changes) {
      this.#loading.delete(tableId);
      const records = this.#tables.get(tableId)?.records;
      if (record) records?.set(id, record);
      else records?.delete(id);
    }
  }
  loadedTables(): Id<'table'>[] { return [...this.#tables.keys()]; }

  async #load(baseId: Id<'base'>, tableId: Id<'table'>): Promise<void> {
    // The first piece is read after the promise is in the list.
    await Promise.resolve();
    const [mine, table] = [this.#loading.get(tableId), this.schema(baseId)?.tables.get(tableId)];
    if (!mine || !table) return;
    try {
      const loading = loadingTable(this.#db, table);
      for (let step = loading.next(); this.#loading.get(tableId) === mine; step = loading.next()) {
        if (step.done) { this.#tables.set(tableId, { baseId, shape: shapeOf(table), records: step.value, holders: 0 }); return; }
        await new Promise((resolve) => { setImmediate(resolve); });
      }
    } finally { if (this.#loading.get(tableId) === mine) this.#loading.delete(tableId); }
  }
  #take(baseId: Id<'base'>, tableId: Id<'table'>): Taken | null {
    // Always by the newest schema, because others will use this copy too.
    const table = this.schema(baseId)?.tables.get(tableId);
    if (!table) return null;
    const known = this.#tables.get(tableId);
    const kept = known ?? { baseId, shape: shapeOf(table), records: loadTable(this.#db, table), holders: 0 };
    this.#loading.delete(tableId);
    this.#tables.delete(tableId);
    this.#tables.set(tableId, kept);
    kept.holders += 1;
    return { kept, loaded: !known };
  }
  #giveBack(tables: ReadonlyMap<Id<'table'>, Taken>, failed: boolean): void {
    for (const [id, { kept, loaded }] of tables) {
      kept.holders -= 1;
      // Read inside a transaction that was rolled back, so it may show changes that never happened.
      if (failed && loaded && this.#tables.get(id) === kept) this.#tables.delete(id);
    }
    let total = 0;
    for (const { records } of this.#tables.values()) total += records.size;
    for (const [id, { records, holders }] of this.#tables) {
      if (total <= this.#maxRecords) return;
      if (holders > 0) continue;
      this.#tables.delete(id);
      total -= records.size;
    }
  }
}

export class Hold {
  readonly schema: BaseSchema;
  readonly #take: (tableId: Id<'table'>) => Taken | null;
  readonly #giveBack: (tables: ReadonlyMap<Id<'table'>, Taken>, failed: boolean) => void;
  readonly #tables = new Map<Id<'table'>, Taken>();
  constructor(schema: BaseSchema, take: (tableId: Id<'table'>) => Taken | null, giveBack: (tables: ReadonlyMap<Id<'table'>, Taken>, failed: boolean) => void) {
    this.schema = schema; this.#take = take; this.#giveBack = giveBack;
  }
  /** undefined: no such table in this base, or it is in the trash. */
  table(tableId: Id<'table'>): ReadonlyMap<Id<'record'>, StoredRecord> | undefined {
    let taken = this.#tables.get(tableId);
    if (!taken) {
      const found = this.#take(tableId);
      if (!found) return undefined;
      this.#tables.set(tableId, taken = found);
    }
    return taken.kept.records;
  }
  /** Tables read so far. */
  held(): Id<'table'>[] { return [...this.#tables.keys()]; }
  /** `failed`: the transaction was rolled back. */
  release(failed = false): void {
    this.#giveBack(this.#tables, failed);
    this.#tables.clear();
  }
}
