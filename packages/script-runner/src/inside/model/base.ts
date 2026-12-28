import type { Begin } from '../host.ts';
import { Directory } from '../names.ts';
import { SHOWN } from '../show.ts';
import type { Shown } from '../show.ts';
import { toScript } from '../world/boundary.ts';
import { around } from './fieldTypes.ts';
import { Table } from './table.ts';

export class Base {
  readonly #base: Begin['base'];
  readonly #tables: Directory<Table>;
  readonly #people: Directory<Begin['base']['people'][number]>;
  readonly #lists: { tables: unknown; people: unknown };
  constructor({ base, limits }: Begin) {
    this.#base = base;
    const others = around(base.tables, base.timeZone);
    const tables = base.tables.map((table) => new Table(table, others, limits.recordsPerBatch));
    this.#tables = new Directory(tables);
    this.#people = new Directory(base.people);
    this.#lists = { tables: toScript(tables), people: toScript(base.people) };
  }

  get id(): string { return this.#base.id; }
  get name(): string { return this.#base.name; }
  get tables(): unknown { return this.#lists.tables; }
  get activeCollaborators(): unknown { return this.#lists.people; }
  getTable(idOrName: unknown): Table { return this.#tables.get(idOrName, 'This base has no table'); }
  /** null when there is nobody: a person can have left. */
  getCollaborator(idOrName: unknown): unknown { return this.#people.find(idOrName) ?? null; }
  toJSON(): unknown { return { id: this.id, name: this.name }; }
  [SHOWN](): Shown { return { kind: 'Base', values: { id: this.id, name: this.name } }; }
}
