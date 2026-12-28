import type { Field, StoredCell } from '@sharetable/shared';
import type { TypeInfo } from '../../formula/compile.ts';
import type { StaticType } from '../../formula/functionTypes.ts';
import { FormulaDate, FormulaError } from '../../formula/values.ts';
import type { FormulaValue } from '../../formula/values.ts';
import { behaviourOf, isCellError, isEmptyCell, itemsOf, shownField } from '../cells/context.ts';
import type { Behaviour, CellContext } from '../cells/context.ts';
import { cellText } from '../cells/text.ts';

const STATIC: Record<Exclude<Behaviour, 'list' | 'none'>, StaticType> = {
  text: 'text', number: 'number', checkbox: 'checkbox', date: 'date', dateTime: 'dateTime', option: 'text', user: 'text', link: 'text', file: 'text',
};
const SEVERAL: ReadonlySet<Field['type']> = new Set(['multiSelect', 'multiUser', 'link', 'attachment', 'lookup']);

/** What a formula gets to know about a field before it runs. */
export function typeInfoOf(field: Field, context: Pick<CellContext, 'field'>): TypeInfo {
  const behaviour = behaviourOf(field, context);
  const single: StaticType = behaviour === 'none' ? 'blank' : behaviour === 'list' ? 'text' : STATIC[behaviour];
  return behaviour === 'list' || SEVERAL.has(field.type) ? { type: 'list', items: single } : { type: single };
}

/** The cell as a formula sees it: names instead of IDs, dates as dates. An error in the cell is an error of the formula, too. */
export function formulaValueOf(field: Field, cell: StoredCell, context: CellContext): FormulaValue {
  if (isCellError(cell)) throw new FormulaError(cell.error as 'ERROR', cell.message);
  const behaviour = behaviourOf(field, context);
  if (behaviour === 'none') return null;
  if (behaviour === 'checkbox' && field.type !== 'lookup') return cell === true;
  if (field.type === 'count') return typeof cell === 'number' ? cell : 0;
  if (field.type === 'lookup' && Array.isArray(cell)) {
    const broken = (cell as { value: unknown }[]).find((item) => isCellError(item.value))?.value;
    if (isCellError(broken)) throw new FormulaError(broken.error as 'ERROR', broken.message);
  }
  const several = behaviour === 'list' || SEVERAL.has(field.type);
  if (isEmptyCell(cell)) return several ? [] : null;
  const shown = shownField(field, context) ?? field;
  const one = (item: string | number | boolean): FormulaValue => {
    if (behaviour === 'date' || behaviour === 'dateTime') return new FormulaDate(Date.parse(String(item)), String(item).length > 10);
    // Single select, people, links and files are known by their name. As a list of one, so that a comma in a name splits nothing.
    if (behaviour === 'option' || behaviour === 'user' || behaviour === 'link' || behaviour === 'file') return cellText(shown, (SEVERAL.has(shown.type) ? [item] : item) as StoredCell, context);
    return item;
  };
  const values = itemsOf(field, cell).map(one);
  return several ? values : values[0] ?? null;
}
