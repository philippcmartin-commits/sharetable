import type { ScriptRecord } from '../../../../shared/src/index.ts';
import { known } from '../names.ts';
import type { Directory } from '../names.ts';
import { SHOWN } from '../show.ts';
import type { Shown } from '../show.ts';
import { toScript } from '../world/boundary.ts';
import { cellText, cellValue } from './cells.ts';
import { Field } from './field.ts';

/** What was asked for. All records of one answer share it. */
interface Question { tableName: string; fields: Directory<Field>; selected: ReadonlySet<string> }

function selectedField({ tableName, fields, selected }: Question, asked: unknown): ReturnType<typeof Field.source> {
  const field = Field.source(fields.get(asked, `The table "${tableName}" has no field`));
  if (!selected.has(field.id)) {
    throw new Error(`The field "${field.name}" was not read with these records. Add it to "fields" where the script selects them.`);
  }
  return field;
}

/** A copy from the moment it was read. It never changes, whatever happens to the record. */
export class Record {
  readonly #record: ScriptRecord;
  readonly #question: Question;
  constructor(record: ScriptRecord, question: Question) { this.#record = record; this.#question = question; }

  get id(): string { return this.#record.id; }
  get name(): string { return this.#record.name; }
  getCellValue(fieldOrName: unknown): unknown {
    const field = selectedField(this.#question, fieldOrName);
    return cellValue(field, this.#record.cells[field.id]);
  }
  getCellValueAsString(fieldOrName: unknown): string {
    const { id } = selectedField(this.#question, fieldOrName);
    return cellText(this.#record.cells[id], this.#record.strings[id]);
  }
  toJSON(): unknown { return { id: this.id, name: this.name }; }
  [SHOWN](): Shown { return { kind: 'Record', values: { id: this.id, name: this.name } }; }
}

export class QueryResult {
  readonly #records: unknown;
  readonly #recordIds: unknown;
  readonly #byId = new Map<string, Record>();
  constructor(records: readonly ScriptRecord[], question: Question) {
    for (const record of records) this.#byId.set(record.id, new Record(record, question));
    // One list for good: a loop with `query.records[i]` would otherwise copy all of them at every step.
    this.#records = toScript([...this.#byId.values()]);
    this.#recordIds = toScript([...this.#byId.keys()]);
  }
  get records(): unknown { return this.#records; }
  get recordIds(): unknown { return this.#recordIds; }
  getRecord(recordId: unknown): Record {
    const found = this.#byId.get(String(recordId));
    if (!found) throw new Error(`These records have none with the ID "${known(recordId)}"`);
    return found;
  }
  [SHOWN](): Shown { return { kind: 'QueryResult', values: { records: this.#records } }; }
}
