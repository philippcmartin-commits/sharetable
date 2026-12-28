import type { Id, ScriptTable } from '../../../../shared/src/index.ts';
import { ask } from '../calls.ts';
import { Directory, known } from '../names.ts';
import { SHOWN } from '../show.ts';
import type { Shown } from '../show.ts';
import { toScript } from '../world/boundary.ts';
import { entriesOf, isObject } from '../world/kinds.ts';
import { cellToWrite } from './cells.ts';
import { Field } from './field.ts';
import type { Around } from './fieldTypes.ts';
import type { QueryResult, Record as ReadRecord } from './query.ts';
import { recordIdOf, selectRecord, selectRecords } from './selecting.ts';
import type { Source } from './selecting.ts';
import { View } from './view.ts';

export class Table {
  readonly #table: ScriptTable;
  readonly #perBatch: number;
  readonly #fields: Directory<Field>;
  readonly #views: Directory<View>;
  readonly #lists: { fields: unknown; views: unknown };
  readonly #source: Source;
  constructor(table: ScriptTable, others: Around, perBatch: number) {
    this.#table = table;
    this.#perBatch = perBatch;
    const fields = table.fields.map((field) => new Field(field, others));
    this.#fields = new Directory(fields);
    this.#source = { table, fields: this.#fields };
    const views = table.views.map((view) => new View(view, this.#source));
    this.#views = new Directory(views);
    this.#lists = { fields: toScript(fields), views: toScript(views) };
  }

  get id(): string { return this.#table.id; }
  get name(): string { return this.#table.name; }
  get description(): string { return this.#table.description; }
  get url(): string { return this.#table.url; }
  get fields(): unknown { return this.#lists.fields; }
  get views(): unknown { return this.#lists.views; }
  get primaryField(): Field { return this.#field(this.#table.primaryFieldId); }
  getField(idOrName: unknown): Field { return this.#field(idOrName); }
  getView(idOrName: unknown): View { return this.#views.get(idOrName, `The table "${this.#table.name}" has no view`); }

  async selectRecordsAsync(options?: unknown): Promise<QueryResult> { return await selectRecords(this.#source, options); }
  async selectRecordAsync(recordId: unknown, options?: unknown): Promise<ReadRecord | null> { return await selectRecord(this.#source, recordId, options); }

  async createRecordAsync(fields?: unknown): Promise<string | undefined> { return (await this.#create([this.#cells(fields ?? {})]))[0]; }
  async createRecordsAsync(records: unknown): Promise<string[]> {
    return await this.#create(this.#batch('createRecordsAsync', records).map((record) => this.#cells(this.#entry(record, '{ fields: { … } }')['fields'])));
  }
  async updateRecordAsync(recordOrId: unknown, fields: unknown): Promise<void> { await this.#update([{ id: recordIdOf(recordOrId), fields: this.#cells(fields) }]); }
  async updateRecordsAsync(records: unknown): Promise<void> {
    await this.#update(this.#batch('updateRecordsAsync', records).map((record) => {
      const entry = this.#entry(record, '{ id: "rec…", fields: { … } }');
      return { id: recordIdOf(entry['id']), fields: this.#cells(entry['fields']) };
    }));
  }
  async deleteRecordAsync(recordOrId: unknown): Promise<void> { await this.#delete([recordIdOf(recordOrId)]); }
  async deleteRecordsAsync(recordsOrIds: unknown): Promise<void> { await this.#delete(this.#batch('deleteRecordsAsync', recordsOrIds).map(recordIdOf)); }
  toJSON(): unknown { return { id: this.id, name: this.name }; }
  [SHOWN](): Shown { return { kind: 'Table', values: { id: this.id, name: this.name } }; }

  #field(asked: unknown): Field { return this.#fields.get(asked, `The table "${this.#table.name}" has no field`); }
  #entry(record: unknown, shape: string): { [key: string]: unknown } {
    if (!isObject(record) || !isObject(record['fields'])) throw new TypeError(`Each record needs the shape ${shape}`);
    return record;
  }
  #batch(name: string, records: unknown): unknown[] {
    if (!Array.isArray(records)) throw new TypeError(`${name} needs a list of records`);
    if (records.length > this.#perBatch) {
      const most = this.#perBatch;
      throw new RangeError(`${name} takes at most ${most} records at once, these are ${records.length}. `
        + `Send them in parts: while (records.length > 0) await table.${name}(records.splice(0, ${most}));`);
    }
    return entriesOf(records);
  }
  /** By field ID, ready to send. */
  #cells(fields: unknown): { [id: Id<'field'>]: unknown } {
    if (!isObject(fields) || Array.isArray(fields)) throw new TypeError(`The fields need to be an object, like { "${known(this.primaryField.name)}": … }`);
    const out: { [id: Id<'field'>]: unknown } = {};
    for (const name of Object.keys(fields)) {
      const field = Field.source(this.#field(name));
      const value = cellToWrite(field, fields[name]);
      if (value !== undefined) out[field.id] = value;
    }
    return out;
  }
  async #create(records: { [id: Id<'field'>]: unknown }[]): Promise<string[]> {
    return records.length === 0 ? [] : await ask('createRecords', { tableId: this.#table.id, records }).answer;
  }
  async #update(records: { id: Id<'record'>; fields: { [id: Id<'field'>]: unknown } }[]): Promise<void> {
    if (records.length > 0) await ask('updateRecords', { tableId: this.#table.id, records }).answer;
  }
  async #delete(recordIds: Id<'record'>[]): Promise<void> {
    if (recordIds.length > 0) await ask('deleteRecords', { tableId: this.#table.id, recordIds }).answer;
  }
}
