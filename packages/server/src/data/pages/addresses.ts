import { phrase } from '@toastable/shared';
import type { Field, Id, PageConfig, PageProblem } from '@toastable/shared';
import { fieldPlaces } from '../../formula/parse.ts';
import { toShownFormula, toStoredFormula, typedPosition } from '../../formula/rename.ts';
import { FormulaSyntaxError } from '../../formula/tokens.ts';
import type { Unsaid } from '../../language/said.ts';
import { compileAddress } from '../calculation/addresses.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { partsOf } from './parts.ts';

type Seen = (id: Id<'field'>) => Field | undefined;
type Button = Extract<PageConfig, { type: 'list' }>['buttons'][number];

/** The formulas of the buttons that open an address, each through `change`. What is no formula yet, because somebody is still typing, stays as it is. */
function withFormulas(page: PageConfig, change: (formula: string) => string): PageConfig {
  if (!('buttons' in page) || !page.buttons.some(({ address }) => address)) return page;
  const changed = (formula: string): string => { try { return change(formula); } catch (error) { if (error instanceof FormulaSyntaxError) return formula; throw error; } };
  return { ...page, buttons: page.buttons.map((button): Button => (button.address ? { ...button, address: { ...button.address, formula: changed(button.address.formula) } } : button)) };
}
/** As it is stored: with the IDs of the fields, so that another name changes nothing. */
export function storedAddresses(page: PageConfig, schema: BaseSchema, seen: Seen): PageConfig {
  const fields = (schema.tables.get(partsOf(page)[0]?.tableId ?? 'tbl')?.fields ?? []).filter(({ id }) => seen(id));
  const idOf = (text: string): Id<'field'> | null =>
    (fields.find(({ id, name }) => id === text || name === text) ?? fields.find(({ name }) => name.toLowerCase() === text.toLowerCase()))?.id ?? null;
  return withFormulas(page, (formula) => toStoredFormula(formula, idOf));
}
/** As a builder reads and writes it. */
export const shownAddresses = (page: PageConfig, seen: Seen): PageConfig => withFormulas(page, (formula) => shownIn(formula, seen));
const shownIn = (formula: string, seen: Seen): string => toShownFormula(formula, (id) => seen(id as Id<'field'>)?.name ?? null);

/** What is wrong with the formula of this button, or null. The path ends with the first wrong character of the text that a builder reads. */
export function addressProblem(page: Extract<PageConfig, { type: 'list' | 'record' }>, formula: string, seen: Seen): Unsaid<PageProblem> | null {
  const { tableId, fields } = page.source;
  try {
    compileAddress(tableId, formula, seen);
    const listed = new Set<string>(fields.map(({ fieldId }) => fieldId));
    const place = fieldPlaces(formula).find(({ name }) => seen(name as Id<'field'>) && !listed.has(name));
    if (place) throw new FormulaSyntaxError(phrase('The address uses a field that is not in the list of fields of the page'), place.start);
    return null;
  } catch (error) {
    if (error instanceof FormulaSyntaxError) return { path: [typedAt(formula, error.at, seen)], message: error.said };
    throw error;
  }
}
/** A formula with a mistake in its signs is stored as it was typed. */
function typedAt(formula: string, at: number, seen: Seen): number {
  try { return typedPosition(shownIn(formula, seen), formula, at); } catch (error) { if (error instanceof FormulaSyntaxError) return at; throw error; }
}
