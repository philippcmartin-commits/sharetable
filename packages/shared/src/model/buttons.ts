import type { Field } from './fields.ts';
import { COMPUTED_TYPES } from './fieldKinds.ts';

const OPENED: ReadonlySet<string> = new Set(['http:', 'https:', 'mailto:', 'tel:']);
/** The address a button may open, written as browsers write it. null: it isn't one, or it could do something else than lead somewhere.
 * With a name in front, `https://bank.example@other.example` leads to the other one and looks like the bank. */
export function safeAddress(text: string): string | null {
  try {
    const { protocol, href, username, password } = new URL(text);
    return OPENED.has(protocol) && username === '' && password === '' ? href : null;
  } catch { return null; }
}

/** A button that opens an address is worked out like a formula that gives a text (decision 036). Every other field is what it is. */
export function workedAs(field: Field): Field {
  if (field.type !== 'button' || !field.options.address) return field;
  return { ...field, type: 'formula', options: { ...field.options.address, result: 'text' } };
}
/** Whether its cells depend on other cells and are recalculated with them. Takes what a parcel says of a field, too. */
export const isWorkedOut = ({ type, options }: { type: string; options?: unknown }): boolean =>
  (COMPUTED_TYPES as ReadonlySet<string>).has(type) || (type === 'button' && typeof options === 'object' && options !== null && 'address' in options && Boolean(options.address));
