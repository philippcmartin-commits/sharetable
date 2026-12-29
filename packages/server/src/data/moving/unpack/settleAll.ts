import { AppError, isWorkedOut, NAMING_TYPES, newId, phrase, t } from '@toastable/shared';
import type { Field, FieldDefault, FieldInput, Id, Said } from '@toastable/shared';
import type { Database } from '../../../db/open.ts';
import { asValue } from '../../../language/said.ts';
import { compileField, planOf } from '../../calculation/plan.ts';
import type { BaseSchema, LinkField } from '../../memory/schema.ts';
import { namedIn } from '../../structure/reach.ts';
import { settleField } from '../../structure/settle.ts';
import { Breaks } from '../pace.ts';
import type { Leftovers } from '../parcel/left.ts';
import { inputFrom } from './fieldInput.ts';
import { FreeNames } from './names.ts';

/** A field of the parcel with its new IDs, not checked yet. */
export interface Candidate {
  id: Id<'field'>; tableId: Id<'table'>; name: string; description: string; type: Field['type']; options: unknown; /** As the parcel has it. It isn't looked at here. */ begins: unknown;
  /** The parcel has the last results of this field, so if it can't be worked out here they can stay as text. */ hasResults: boolean;
}
export interface DraftTable { id: Id<'table'>; name: string; primaryFieldId: Id<'field'> | null; fields: Field[] }

/**
 * All fields of a base at once, checked by the code that a request goes through (`settleField`), but in memory and with IDs that are known from the
 * start. So it doesn't matter which one comes first, and nothing is worked out in between.
 */
export class Settling {
  readonly #db: Database;
  readonly #schema: { id: Id<'base'>; timeZone: string; isArriving: true; tables: Map<Id<'table'>, DraftTable>; fields: Map<Id<'field'>, Field>; defaults: Map<Id<'field'>, FieldDefault> };
  readonly #left: Leftovers;
  /** Computed ones that are a text with the last results now. */ readonly texts = new Set<Id<'field'>>();
  readonly #candidates = new Map<Id<'field'>, Candidate>();
  readonly #breaks = new Breaks();

  constructor(db: Database, base: { id: Id<'base'>; timeZone: string }, tables: readonly DraftTable[], left: Leftovers) {
    this.#db = db;
    this.#schema = { ...base, isArriving: true, tables: new Map(tables.map((table) => [table.id, table])), fields: new Map(), defaults: new Map() };
    this.#left = left;
  }
  get schema(): BaseSchema { return { ...this.#schema }; }

  async all(candidates: readonly Candidate[]): Promise<void> {
    for (const one of candidates) this.#candidates.set(one.id, one);
    const needsOthers = (one: Candidate): boolean => isWorkedOut(one) || one.type === 'modifiedTime' || one.type === 'modifiedBy';
    for (const one of candidates) if (!needsOthers(one)) { const problem = this.#settle(one); if (problem !== null) this.#giveUp(one, problem); await this.#breaks.maybe(); }
    this.#pairLinks();
    await this.#computed(candidates.filter(needsOthers));
    await this.#breakCircles();
    const places = new Map(candidates.map((one, index) => [one.id, index]));
    for (const table of this.#schema.tables.values()) table.fields.sort((a, b) => (places.get(a.id) ?? Infinity) - (places.get(b.id) ?? Infinity));
  }

  /** null: it is there now. Otherwise why not. */
  #settle(one: Candidate): Said | null {
    const input = inputFrom(one);
    if ('why' in input) return input.why;
    try { this.#add(this.#settled(one, input)); return null; } catch (error) {
      if (error instanceof AppError) return error.said;
      throw error;
    }
  }
  #settled({ id, tableId }: Candidate, input: FieldInput): Field {
    const { fields } = this.#schema;
    const field = settleField({ db: this.#db, schema: this.#schema, tableId, id, before: null, seen: (one) => fields.get(one), opens: () => true }, input);
    if (field.type !== 'formula' && field.type !== 'rollup') return field;
    // Filters of the next fields depend on it.
    return { ...field, options: { ...field.options, result: compileField(field, (one) => fields.get(one)).result } } as Field;
  }
  #add(field: Field): void {
    this.#schema.tables.get(field.tableId)?.fields.push(field);
    this.#schema.fields.set(field.id, field);
  }
  #say({ tableId, name, type, options }: Candidate, how: 'changed' | 'missing', why: Said): void {
    this.#left.add({ where: `${this.#schema.tables.get(tableId)?.name ?? ''} / ${name}`, what: isFormula({ type, options }) ? 'formula' : 'field', how, why, original: { type, options } });
  }
  /** What can't be worked out here stays as a text if the last results are there. */
  #giveUp(one: Candidate, why: Said): void {
    if (one.type === 'button' && isWorkedOut(one)) {
      // Without its address it can still be there, and somebody can write another one.
      const { address: _address, ...options } = one.options as Record<string, unknown>;
      if (this.#settle({ ...one, options }) === null) { this.#say(one, 'changed', phrase('The button opens nothing any more. {why}', { why: asValue(why) })); return; }
    }
    if (!one.hasResults) { this.#say(one, 'missing', why); return; }
    this.texts.add(one.id);
    this.#add({ id: one.id, tableId: one.tableId, name: one.name, description: one.description, type: 'longText', options: { rich: false } });
    this.#say(one, 'changed', phrase('It holds the last results as text and is not worked out any more. {why}', { why: asValue(why) }));
  }

  /** Two links are the two sides of one if each names the other and they lead to each other's table. */
  #pairLinks(): void {
    const { fields } = this.#schema;
    const wanted = (field: Field | undefined): Record<string, unknown> => (field ? this.#candidates.get(field.id)?.options : null) as Record<string, unknown> | null ?? {};
    for (const id of [...fields.keys()]) {
      const field = fields.get(id);
      if (field?.type !== 'link' || field.options.reverseFieldId !== null) continue;
      const { reverseFieldId, side } = wanted(field);
      if (reverseFieldId === null || reverseFieldId === undefined) continue;
      const other = fields.get(reverseFieldId as Id<'field'>);
      const isPair = other?.type === 'link' && other.id !== field.id && other.options.reverseFieldId === null && wanted(other)['reverseFieldId'] === field.id
        && other.options.tableId === field.tableId && field.options.tableId === other.tableId;
      if (!isPair) { this.#say(this.#candidates.get(field.id)!, 'changed', phrase('The field on the other side of this link is not there')); continue; }
      const mine = side === 'to' ? 'to' : 'from';
      this.#replace({ ...field, options: { ...field.options, reverseFieldId: other.id, side: mine } });
      this.#replace({ ...other, options: { ...other.options, reverseFieldId: field.id, side: mine === 'from' ? 'to' : 'from' } });
    }
  }
  #replace(field: LinkField): void {
    const table = this.#schema.tables.get(field.tableId);
    if (table) table.fields = table.fields.map((one) => (one.id === field.id ? field : one));
    this.#schema.fields.set(field.id, field);
  }

  /** Those that need nothing open come first. What is left then stands on a circle, or names a field by its name instead of its ID. */
  async #computed(candidates: readonly Candidate[]): Promise<void> {
    const open = new Map(candidates.map((one) => [one.id, one]));
    const users = new Map<Id<'field'>, Candidate[]>();
    const missing = new Map<Id<'field'>, number>();
    for (const one of candidates) {
      const needs = new Set(needsOf(one).filter((id) => open.has(id)));
      missing.set(one.id, needs.size);
      for (const id of needs) users.set(id, [...(users.get(id) ?? []), one]);
      await this.#breaks.maybe();
    }
    const ready = candidates.filter((one) => missing.get(one.id) === 0);
    const later = new Map<Id<'field'>, Candidate>();
    for (const one of ready) {
      open.delete(one.id);
      const problem = this.#settle(one);
      if (problem !== null) { if (isFormula(one) || needsOf(one).some((id) => later.has(id))) later.set(one.id, one); else this.#giveUp(one, problem); }
      for (const user of users.get(one.id) ?? []) { const count = (missing.get(user.id) ?? 0) - 1; missing.set(user.id, count); if (count === 0) ready.push(user); }
      await this.#breaks.maybe();
    }
    for (const one of open.values()) this.#giveUp(one, phrase('This field would need its own result'));
    for (const one of later.values()) { const problem = this.#settle(one); if (problem !== null) this.#giveUp(one, problem); await this.#breaks.maybe(); }
  }

  /** Every table has a field that names its records. `plain`: none that is worked out, because that could stand on the next circle. */
  async #choosePrimaries(plain: boolean): Promise<void> {
    for (const table of this.#schema.tables.values()) {
      await this.#breaks.maybe();
      const wanted = table.fields.find((field) => field.id === table.primaryFieldId);
      if (wanted && NAMING_TYPES.has(wanted.type)) continue;
      let field = table.fields.find((one) => NAMING_TYPES.has(one.type) && !(plain && isWorkedOut(one)));
      if (!field) {
        const taken = new FreeNames();
        for (const one of table.fields) taken.take(one.name, one.name);
        this.#add(field = { id: newId('field'), tableId: table.id, name: taken.take(t('Name'), t('Name')), description: '', type: 'text', options: {} });
      }
      table.primaryFieldId = field.id;
      this.#left.add({ where: table.name, what: 'field', how: 'changed', why: phrase('The records are named by “{name}”, because the field that did it before cannot do that here', { name: field.name }) });
    }
  }

  /** A record is named by a field that can show links again. Only the plan of the whole base finds such a circle. */
  async #breakCircles(): Promise<void> {
    // The first round breaks the circles there are, and after it nothing makes a new one.
    for (let isFirst = true; ; isFirst = false) {
      await this.#choosePrimaries(!isFirst);
      const { circular } = planOf(this.schema).graph;
      const onIt = [...circular].flatMap((id) => { const field = this.#schema.fields.get(id); return field && isWorkedOut(field) ? [field] : []; });
      if (onIt.length === 0) return;
      for (const field of onIt) { this.#take(field); this.#giveUp(this.#candidates.get(field.id)!, phrase('This field would need its own result')); }
      // Whatever read one of them is checked again, because that is a text now or gone.
      for (const field of [...this.#schema.fields.values()]) {
        if (!isWorkedOut(field) || !namedIn(field).some((id) => circular.has(id))) continue;
        this.#take(field);
        const candidate = this.#candidates.get(field.id)!;
        const problem = this.#settle(candidate);
        if (problem !== null) this.#giveUp(candidate, problem);
      }
    }
  }
  #take(field: Field): void {
    const table = this.#schema.tables.get(field.tableId);
    if (table) table.fields = table.fields.filter((one) => one.id !== field.id);
    this.#schema.fields.delete(field.id);
  }
}

const needsOf = (one: Candidate): Id<'field'>[] => {
  const input = inputFrom(one);
  return 'why' in input ? [] : namedIn({ ...one, options: input.options } as Field);
};
/** Its text can name fields by their names. */
const isFormula = ({ type, options }: Pick<Candidate, 'type' | 'options'>): boolean => type === 'formula' || type === 'rollup' || (type === 'button' && isWorkedOut({ type, options }));
