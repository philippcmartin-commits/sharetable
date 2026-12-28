import type { ScriptField } from '../../../../shared/src/index.ts';
import { SHOWN } from '../show.ts';
import type { Shown } from '../show.ts';
import { toScript } from '../world/boundary.ts';
import { isComputed, publicType } from './fieldTypes.ts';
import type { Around } from './fieldTypes.ts';

export class Field {
  readonly #field: ScriptField;
  readonly #around: Around;
  #known: { type: string; options: unknown } | null = null;
  constructor(field: ScriptField, others: Around) { this.#field = field; this.#around = others; }
  /** What the server sent, for our own code. */
  static source(field: Field): ScriptField { return field.#field; }

  get id(): string { return this.#field.id; }
  get name(): string { return this.#field.name; }
  get description(): string { return this.#field.description; }
  get type(): string { return this.#translated().type; }
  get options(): unknown { return this.#translated().options; }
  get isComputed(): boolean { return isComputed(this.#field.type); }
  toJSON(): unknown { return { id: this.id, name: this.name, type: this.type }; }
  [SHOWN](): Shown { return { kind: 'Field', values: { id: this.id, name: this.name, type: this.type } }; }

  /** The options are copied for the script once, because loops over records ask for them again and again. */
  #translated(): { type: string; options: unknown } {
    if (!this.#known) {
      const { type, options } = publicType(this.#field, this.#around);
      this.#known = { type, options: toScript(options) };
    }
    return this.#known;
  }
}
