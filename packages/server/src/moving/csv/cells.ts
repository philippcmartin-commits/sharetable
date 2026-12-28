import { AppError, ColumnChanges, phrase, precisionOf, readable } from '@sharetable/shared';
import type { Field, Id, ImportTable, Said, SelectOption, StoredCell } from '@sharetable/shared';
import { convertToCell } from '../../data/cells/convert.ts';
import type { TextLookups } from '../../data/cells/convert.ts';
import type { CellContext } from '../../data/cells/context.ts';
import type { Leftovers } from '../../data/moving/parcel/left.ts';
import { withOptions } from '../../data/records/options.ts';
import type { SelectField } from '../../data/records/options.ts';

/** Values that don't fit are listed with their row, the first of each column. Then only their number counts. */
const LISTED = 50;
const NOBODY: TextLookups = { user: () => null, record: () => null };
export const MOST_OPTIONS = 2000;

/** The names of a table's records. */
export class RecordNames {
  /** null: several have this name. */ readonly #rows = new Map<string, Id<'record'> | null>();
  add(name: string, id: Id<'record'>): void { const key = name.trim(); if (key !== '') this.#rows.set(key, this.#rows.has(key) ? null : id); }
  /** undefined: no record has it. */ find(name: string): Id<'record'> | null | undefined { return this.#rows.get(name.trim()); }
}

/** One column on its way into a field: every value as it is stored, or an entry in the report. */
export class ArrivingColumn {
  readonly field: Field;
  readonly column: ImportTable['columns'][number];
  readonly #where: string;
  readonly #left: Leftovers;
  readonly #context: CellContext;
  readonly #names: RecordNames | null;
  readonly #changes: ColumnChanges | null;
  #precision = 0;
  #listed = 0;
  constructor({ field, column, where, left, timeZone, names }: { field: Field; column: ImportTable['columns'][number]; where: string; left: Leftovers; timeZone: string; names: RecordNames | null }) {
    this.field = field; this.column = column; this.#where = where; this.#left = left; this.#names = names;
    this.#changes = names ? null : new ColumnChanges({ type: field.type, writing: column, timeZone });
    this.#context = { field: () => undefined, linkName: () => '', user: () => undefined, file: () => undefined, timeZone };
  }

  cell(value: string, line: number): StoredCell {
    if (value.trim() === '') { this.#changes?.add(value, line); return null; }
    if (this.#names) return this.#linked(value, line, this.#names);
    try {
      const converted = convertToCell(this.field, readable(this.field.type, value, this.column), this.#context, NOBODY);
      if ('cell' in converted) {
        this.#changes?.add(value, line);
        if (this.field.type === 'number') this.#precision = Math.max(this.#precision, precisionOf([value], this.column));
        return converted.cell;
      }
      this.#lose(line, phrase('This choice is too long, or there are too many'), value);
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      this.#lose(line, error.said, value);
    }
    return null;
  }
  /** After the last value: what became different goes into the report, and a number shows as many digits as its values have. */
  finish(): Field {
    for (const { why, count, examples } of this.#changes?.found ?? []) {
      // no text
      this.#left.add({ where: this.#where, what: 'value', how: 'changed', why, count, ...(examples.length === 0 ? {} : { original: examples.map(({ row, value }) => `Row ${row}: ${value}`).join('\n') }) });
    }
    if (this.field.type !== 'number') return this.field;
    return { ...this.field, options: { ...this.field.options, precision: Math.max(this.field.options.precision, this.#precision) } };
  }
  /** The whole value first: a name can have a comma in it. */
  #linked(value: string, line: number, names: RecordNames): StoredCell {
    const found = new Set<Id<'record'>>();
    for (const part of names.find(value) === undefined ? value.split(',') : [value]) {
      if (part.trim() === '') continue;
      const id = names.find(part);
      if (id) found.add(id);
      else this.#lose(line, id === null ? phrase('Several records of the other table have this name') : phrase('No record of the other table has this name'), part.trim());
    }
    return found.size > 0 ? [...found] : null;
  }
  #lose(line: number, why: Said, original: string): void {
    this.#listed += 1;
    const what = this.#names ? 'link' : 'value';
    if (this.#listed <= LISTED) this.#left.add({ where: phrase('{where}, row {line}', { where: this.#where, line: String(line) }), what, how: 'missing', why, original });
    else this.#left.add({ where: phrase('{where}, more rows', { where: this.#where }), what, how: 'missing', why });
  }
}

/** The choices of a column, collected from all its values. */
export class ColumnOptions {
  /** By their name in small letters, because "Open" and "open" are one choice. */ readonly #names = new Map<string, string>();
  add(value: string): void {
    const name = value.trim();
    if (name !== '' && name.length <= 200 && this.#names.size <= MOST_OPTIONS && !this.#names.has(name.toLowerCase())) this.#names.set(name.toLowerCase(), name);
  }
  /** null: more than a field can have. */
  options(): SelectOption[] | null {
    if (this.#names.size > MOST_OPTIONS) return null;
    return withOptions({ options: { options: [] } } as unknown as SelectField, [...this.#names.values()]).options.options;
  }
}
