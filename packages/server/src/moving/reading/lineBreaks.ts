import { phrase } from '@sharetable/shared';
import type { ParcelField } from '@sharetable/shared';
import type { Leftovers } from '../../data/moving/parcel/left.ts';
import { Examples } from './examples.ts';

/** Fields of one line. Saving makes a space of every line break in them. */
const ONE_LINE: ReadonlySet<ParcelField['type']> = new Set(['text', 'url', 'email', 'phone']);
const LONGEST_EXAMPLE = 200;

/** Line breaks in fields that have only one line here. Whether there are any is only known once all records are read. */
export class LineBreaks {
  readonly #found = new Examples<string>();

  see({ id, type }: Pick<ParcelField, 'id' | 'type'>, value: unknown): void {
    if (typeof value === 'string' && ONE_LINE.has(type) && /[\r\n]/.test(value)) this.#found.see(id, value.slice(0, LONGEST_EXAMPLE));
  }
  /** The field as it has to be for its values. A plain text becomes a long one and keeps them. An address would be none any more, so there it is only said. */
  settle(field: ParcelField, where: string, left: Leftovers): ParcelField {
    const found = this.#found.of(field.id);
    if (!found) return field;
    if (field.type !== 'text') { this.#found.say(field.id, left, { where, what: 'value', how: 'changed', why: phrase('Line breaks became spaces, because this kind of field has one line here') }); return field; }
    left.add({ where, what: 'field', how: 'changed', why: phrase('It is long text here, because some of its values have more than one line'), original: { values: found.count, examples: found.examples } });
    return { ...field, type: 'longText', options: { rich: false } };
  }
}
