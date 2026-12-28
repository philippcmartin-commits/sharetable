import type { ApiRecord } from '@sharetable/shared';

/**
 * Values that this person has entered and the server hasn't answered yet, by record. They lie in layers over what the server sent, the newest on top:
 * the answer to the first of two quick changes must not show the first value again, and neither may a change by somebody else to another field.
 */
export class OwnValues {
  readonly #layers = new Map<string, readonly { fields: Record<string, unknown> }[]>();
  /** Until the answer is called. */
  add(id: string, fields: Record<string, unknown>): () => void {
    const layer = { fields };
    this.#layers.set(id, [...this.#layers.get(id) ?? [], layer]);
    return () => {
      const rest = (this.#layers.get(id) ?? []).filter((one) => one !== layer);
      if (rest.length > 0) this.#layers.set(id, rest); else this.#layers.delete(id);
    };
  }
  has(id: string): boolean { return this.#layers.has(id); }
  over<R extends ApiRecord>(record: R): R {
    const layers = this.#layers.get(record.id);
    return layers ? { ...record, fields: Object.assign({}, record.fields, ...layers.map(({ fields }) => fields)) as R['fields'] } : record;
  }
}
