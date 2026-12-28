import { AppError, summariesOf } from '@sharetable/shared';
import type { Field, StoredCell, Summary, SummaryShape, SummaryValue } from '@sharetable/shared';
import { behaviourOf, isEmptyCell, itemsOf } from '../cells/context.ts';
import type { CellContext } from '../cells/context.ts';
import type { Path } from '../records/values.ts';

/** Several per field are possible. */
export interface AskedSummary { field: Field; kind: Summary }

const shapeOf = (field: Field, context: Pick<CellContext, 'field'>): SummaryShape => {
  const behaviour = behaviourOf(field, context);
  if (behaviour === 'number' || behaviour === 'checkbox') return behaviour;
  return behaviour === 'date' || behaviour === 'dateTime' ? 'date' : 'other';
};
export function needFittingSummary({ field, kind }: AskedSummary, context: Pick<CellContext, 'field'>, path: Path): void {
  if (behaviourOf(field, context) === 'none' || !summariesOf(shapeOf(field, context)).includes(kind)) throw new AppError('invalidRequest', 'This field has no such summary', { path });
}

/** One summary over the cells `at(from)` to `at(to - 1)`, already as the person sees them. A lookup counts each of its values. */
export function summarise({ field, kind }: AskedSummary, at: (place: number) => StoredCell, from: number, to: number): SummaryValue {
  if (kind === 'filled' || kind === 'empty' || kind === 'checked' || kind === 'unchecked') {
    const counts = kind === 'filled' || kind === 'empty' ? isEmptyCell : (cell: StoredCell) => cell !== true && !itemsOf(field, cell).includes(true);
    let without = 0;
    for (let place = from; place < to; place += 1) if (counts(at(place))) without += 1;
    return kind === 'empty' || kind === 'unchecked' ? without : to - from - without;
  }
  const items: Item[] = [];
  for (let place = from; place < to; place += 1) {
    const cell = at(place);
    if (typeof cell === 'number' || (typeof cell === 'string' && cell !== '')) items.push(cell);
    else if (cell !== null) items.push(...itemsOf(field, cell));
  }
  return kind === 'unique' ? new Set(items).size : measured(kind, items);
}
type Item = string | number | boolean;
function measured(kind: 'sum' | 'average' | 'median' | 'min' | 'max', items: readonly Item[]): SummaryValue {
  if (items.length === 0) return kind === 'sum' ? 0 : null;
  const numbers = items.filter((item) => typeof item === 'number');
  // Dates are texts in ISO form, which sort like the days they stand for.
  if (numbers.length === 0) {
    if (kind !== 'min' && kind !== 'max') return null;
    return items.map(String).reduce((best, one) => ((kind === 'min') === one < best ? one : best));
  }
  switch (kind) {
    case 'min': return numbers.reduce((best, one) => Math.min(best, one));
    case 'max': return numbers.reduce((best, one) => Math.max(best, one));
    case 'median': {
      const sorted = numbers.toSorted((a, b) => a - b);
      const middle = Math.floor(sorted.length / 2);
      return sorted.length % 2 === 1 ? sorted[middle] ?? null : finite(((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2);
    }
    default: { const sum = numbers.reduce((total, one) => total + one, 0); return finite(kind === 'sum' ? sum : sum / numbers.length); }
  }
}
/** Without the last digits, which are only noise of adding: 0.1 + 0.2. */
const finite = (value: number): number | null => (Number.isFinite(value) ? Number(value.toPrecision(15)) : null);
