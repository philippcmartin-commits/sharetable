import { phrase } from '@toastable/shared';
import type { Id, ReadCell, StoredCell, StoredRecord, TableAccess } from '@toastable/shared';
import type { CompiledFormula } from '../../formula/compile.ts';
import { FormulaSyntaxError } from '../../formula/tokens.ts';
import { toldError } from '../../formula/messages.ts';
import { isCellError } from '../cells/context.ts';
import type { BaseSchema } from '../memory/schema.ts';
import type { Reading } from '../memory/stage.ts';
import { addressCalculator } from './calculators.ts';
import { compileField } from './plan.ts';

/** The formula of a button that belongs to a page and is no field of the table. Throws a FormulaSyntaxError. */
export function compileAddress(tableId: Id<'table'>, formula: string, seen: Parameters<typeof compileField>[1]): CompiledFormula {
  const field = { id: 'fld', tableId, name: '', description: '', type: 'formula', options: { formula, result: 'text', timeZone: 'UTC' } } as const;
  const compiled = compileField(field, seen);
  // Records keep the time of a change only for fields that a formula of the table asks for.
  if (compiled.modifiedOf !== null && compiled.modifiedOf !== 'any') throw new FormulaSyntaxError(phrase('A button of a page can\'t ask when single fields were changed. LAST_MODIFIED_TIME() without fields works'), 0);
  if (compiled.result !== 'text') throw new FormulaSyntaxError(phrase('The formula of a button has to give a text with an address'), 0);
  return compiled;
}

const known = new WeakMap<BaseSchema, Map<string, CompiledFormula | null>>();
/** Once per version of the schema. null: it can't be worked out any more, and the page leaves the button out. */
function compiledIn(schema: BaseSchema, tableId: Id<'table'>, formula: string): CompiledFormula | null {
  let all = known.get(schema);
  if (!all) known.set(schema, all = new Map());
  const key = `${tableId} ${formula}`;
  const found = all.get(key);
  if (found !== undefined) return found;
  let compiled: CompiledFormula | null = null;
  try { compiled = compileAddress(tableId, formula, (id) => schema.fields.get(id)); } catch (error) { if (!(error instanceof FormulaSyntaxError)) throw error; }
  all.set(key, compiled);
  return compiled;
}

/** What the buttons of a page open for one record, by the ID of the button. Everybody gets the same, as from a formula field. null: the page has none that open an address. */
export function addressesOn(stage: Reading, { tableId, doorButtons = [] }: Pick<TableAccess, 'tableId' | 'doorButtons'>): ((record: StoredRecord) => Record<string, ReadCell>) | null {
  const buttons = doorButtons.flatMap(({ id, formula, timeZone }) => {
    const compiled = compiledIn(stage.schema, tableId, formula);
    return compiled ? [[id, addressCalculator(stage, compiled, timeZone)] as const] : [];
  });
  return buttons.length === 0 ? null : (record) => Object.fromEntries(buttons.map(([id, calculate]) => [id, told(calculate(record))]));
}
const told = (cell: StoredCell): ReadCell => (isCellError(cell) ? toldError(cell as Parameters<typeof toldError>[0]) : cell) as ReadCell;
