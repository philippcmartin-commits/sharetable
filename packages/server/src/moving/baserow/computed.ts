import { phrase } from '@sharetable/shared';
import type { Leftovers } from '../../data/moving/parcel/left.ts';
import { asValue } from '../../language/said.ts';
import type { BaserowField } from './assumptions.ts';
import { asText, cell, dateLook, durationLook, numberLook, originalOf, planned, storedContent } from './fields.ts';
import type { Content, PlannedField } from './fields.ts';
import type { Kind } from './formulas/functions.ts';
import { Untranslatable } from './formulas/parse.ts';
import { SUMS, translate } from './formulas/translate.ts';
import { fieldId } from './ids.ts';

export interface TableThere { id: number; name: string; fields: readonly BaserowField[] }
export interface PlannedTable { there: TableThere; fields: PlannedField[]; /** Not here at all. */ without: BaserowField[] }

const KINDS: Readonly<Record<string, Kind>> = {
  text: 'text', char: 'text', long_text: 'text', url: 'text', email: 'text', phone_number: 'text', uuid: 'text', single_select: 'text', ai: 'text',
  number: 'number', rating: 'number', autonumber: 'number', count: 'number', boolean: 'boolean', date: 'date', created_on: 'date', last_modified: 'date', duration: 'duration', date_interval: 'duration',
  link_row: 'list', multiple_select: 'list', multiple_collaborators: 'list', file: 'list', lookup: 'list', array: 'list',
};
const kindThere = ({ type, formula_type: result }: BaserowField): Kind => KINDS[type === 'formula' || type === 'rollup' ? result ?? '' : type] ?? 'unknown';

/** All fields of all tables that come along. What is worked out can need fields of any table, so they are planned together. */
export function planFields(tables: readonly TableThere[], left: Leftovers): PlannedTable[] {
  return new Planner(tables, left).plan();
}
class Planner {
  readonly #tables: ReadonlyMap<number, TableThere>;
  readonly #left: Leftovers;
  readonly #places = new Map<number, { there: BaserowField; table: TableThere }>();
  /** A text: there is none here, and why. null: it is being worked out right now. */ readonly #found = new Map<number, Content | string | null>();
  constructor(tables: readonly TableThere[], left: Leftovers) {
    this.#tables = new Map(tables.map((table) => [table.id, table]));
    this.#left = left;
    for (const table of tables) for (const there of table.fields) this.#places.set(there.id, { there, table });
  }

  plan(): PlannedTable[] {
    return [...this.#tables.values()].map((there) => {
      const table: PlannedTable = { there, fields: [], without: [] };
      for (const field of there.fields) {
        const where = `${there.name} / ${field.name}`;
        const content = this.#contentOf(field, there);
        if (typeof content !== 'string') { table.fields.push(planned(field, content, where, this.#left)); continue; }
        table.without.push(field);
        this.#left.add({ where, what: 'field', how: 'missing', why: content, original: originalOf(field) });
      }
      return table;
    });
  }

  #contentOf(there: BaserowField, table: TableThere): Content | string {
    const known = this.#found.get(there.id);
    if (known === null) throw new Untranslatable(phrase('It needs its own result'));
    if (known !== undefined) return known;
    this.#found.set(there.id, null);
    let content: Content | string;
    // A record has one number.
    if (there.type === 'autonumber' && table.fields.find(({ type }) => type === 'autonumber') !== there) content = cell('number', { precision: 0 }, phrase('It keeps its numbers, but only the first field of this kind counts on'));
    else try { content = storedContent(there, new Set(this.#tables.keys())) ?? this.#computed(there, table); } catch (error) {
      if (!(error instanceof Untranslatable)) throw error;
      content = asText(phrase('It holds the last results as text and is not worked out any more. {why}', { why: asValue(error.said) }));
    }
    this.#found.set(there.id, content);
    return content;
  }

  #computed(there: BaserowField, table: TableThere): Content {
    if (there.type === 'formula') return this.#formula(there, table);
    const linkField = table.fields.find(({ id }) => id === there.through_field_id);
    if (!linkField) throw new Untranslatable(phrase('The link that it needs is not there'));
    if (there.type === 'count') return shown('count', { linkFieldId: this.#link(linkField, table), filter: null });
    const target = this.#fieldsBehind(linkField).find(({ id }) => id === there.target_field_id);
    if (there.type === 'lookup') return this.#lookup(linkField, target, table);
    const sum = there.rollup_function ?? '';
    if (!Object.hasOwn(SUMS, sum)) throw new Untranslatable(phrase('It sums up in a way that has no counterpart here'));
    return this.#rollup(there, linkField, target, SUMS[sum]!, table);
  }
  #formula(there: BaserowField, table: TableThere): Content {
    const byName = (name: string): BaserowField => table.fields.find((one) => one.name === name) ?? fail(phrase('It names a field that is not there'));
    const result = translate(there.formula ?? '', {
      field: (name) => { const field = byName(name); return { id: fieldId(field.id), kind: this.#kindHere(field, table) }; },
      lookup: (link, name) => {
        const linkField = byName(link);
        const target = this.#fieldsBehind(linkField).find((one) => one.name === name);
        const same = table.fields.find((one) => one.type === 'lookup' && one.through_field_id === linkField.id && one.target_field_id === target?.id && target !== undefined);
        return same && this.#kindHere(same, table) === 'list' ? fieldId(same.id) : null;
      },
    });
    if (result.type === 'formula') return shown('formula', { formula: result.formula, timeZone: 'UTC', ...formatOf(there) });
    const linkField = byName(result.link);
    const target = this.#fieldsBehind(linkField).find(({ name }) => name === result.target);
    return result.type === 'lookup' ? this.#lookup(linkField, target, table) : this.#rollup(there, linkField, target, result.formula, table);
  }
  #lookup(linkField: BaserowField, target: BaserowField | undefined, table: TableThere): Content {
    return shown('lookup', { linkFieldId: this.#link(linkField, table), targetFieldId: this.#target(target), filter: null });
  }
  #rollup(there: BaserowField, linkField: BaserowField, target: BaserowField | undefined, formula: string, table: TableThere): Content {
    const options = { linkFieldId: this.#link(linkField, table), targetFieldId: this.#target(target), filter: null, formula, timeZone: 'UTC', ...formatOf(there) };
    if (this.#kindHere(target!, this.#places.get(target!.id)!.table) === 'text' && !formula.startsWith('COUNTA')) throw new Untranslatable(phrase('It sums up something that is text here'));
    return shown('rollup', options);
  }

  #fieldsBehind({ type, link_row_table_id: id }: BaserowField): readonly BaserowField[] {
    return (type === 'link_row' && id !== null ? this.#tables.get(id)?.fields : undefined) ?? fail(phrase('It reads a table that did not come along'));
  }
  #link(there: BaserowField, table: TableThere): string {
    const content = this.#contentOf(there, table);
    return typeof content !== 'string' && content.type === 'link' ? fieldId(there.id) : fail(phrase('The link that it needs did not come along'));
  }
  #target(there: BaserowField | undefined): string {
    if (!there) return fail(phrase('The field that it reads is not there'));
    return typeof this.#contentOf(there, this.#places.get(there.id)!.table) === 'string' ? fail(phrase('The field that it reads did not come along')) : fieldId(there.id);
  }
  /** What a formula may take it for. A field that is text here only because it couldn't come along is no number any more. */
  #kindHere(there: BaserowField, table: TableThere): Kind {
    const content = this.#contentOf(there, table);
    if (typeof content === 'string') return fail(phrase('It names a field that did not come along'));
    const kind = kindThere(there);
    if (content.goes === 'text' && kind !== 'text') return fail(phrase('It names a field that is only text here'));
    return kind;
  }
}
const fail = (why: string): never => { throw new Untranslatable(why); };
const shown = (type: Content['type'], options: unknown): Content => ({ type, options, goes: 'shown' });

/** A result looks like it did there. */
function formatOf(there: BaserowField): { format?: unknown } {
  switch (kindThere(there)) {
    case 'number': { const { type, options } = numberLook(there); return { format: { type, options } }; }
    case 'duration': return { format: { type: 'duration', options: { format: durationLook(there) } } };
    case 'date': { const { withTime, format, hour12 } = dateLook(there); return { format: withTime ? { type: 'dateTime', options: { format, hour12 } } : { type: 'date', options: { format } } }; }
    default: return {};
  }
}
