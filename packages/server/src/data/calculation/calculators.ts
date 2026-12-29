import { phrase, safeAddress, workedAs } from '@toastable/shared';
import type { CellError, Field, Id, LookupItem, Scalar, StoredCell, StoredRecord } from '@toastable/shared';
import type { CompiledFormula, FormulaRow } from '../../formula/compile.ts';
import { FormulaError, ListLimit } from '../../formula/values.ts';
import type { FormulaValue } from '../../formula/values.ts';
import { cellOf, isCellError, isEmptyCell, itemsOf } from '../cells/context.ts';
import { compileFilter } from '../filter/compile.ts';
import type { Matcher } from '../filter/compile.ts';
import type { Reading, Stage } from '../memory/stage.ts';
import type { Plan } from './plan.ts';
import { formulaValueOf } from './values.ts';

type Of<T extends Field['type']> = Extract<Field, { type: T }>;
/** Works out one cell from the records as they are inside the transaction. */
type Calculator = (record: StoredRecord) => StoredCell;

const failed = (message: string, error: CellError['error'] = 'ERROR'): CellError => ({ error, message });

/** null: the field is not a computed one. */
export function calculatorOf(stage: Stage, plan: Plan, one: Field): Calculator | null {
  const field = workedAs(one);
  if (field.type !== 'formula' && field.type !== 'lookup' && field.type !== 'rollup' && field.type !== 'count') return null;
  if (plan.graph.circular.has(field.id)) return () => failed(phrase('This field needs itself'), 'CIRCULAR');
  switch (field.type) {
    case 'formula': { const calculate = formula(stage, plan, field); return one.type === 'button' ? (record) => asAddress(calculate(record)) : calculate; }
    case 'rollup': return rollup(stage, plan, field);
    case 'lookup': return lookup(stage, field);
    case 'count': { const linked = linkedThrough(stage, field); return linked ? (record) => linked(record).length : () => failed(phrase('The link of this field was deleted')); }
  }
}

/** The linked records that match the filter of the field, in their order in the cell. null: the link is gone. */
function linkedThrough(stage: Stage, field: Of<'lookup' | 'rollup' | 'count'>): ((record: StoredRecord) => StoredRecord[]) | null {
  const link = stage.schema.fields.get(field.options.linkFieldId);
  if (link?.type !== 'link') return null;
  const { filter } = field.options;
  // Everybody sees the same result, so there is no "current user" here and the values are the full ones.
  const matches: Matcher = filter ? compileFilter(filter, { ...stage.context, userId: null, usersInMyGroups: new Set(), nowMs: stage.nowMs }) : () => true;
  return (record) => ((record.cells[link.id] ?? []) as Id<'record'>[]).flatMap((id) => {
    const linked = stage.record(link.options.tableId, id);
    return linked && matches(linked) ? [linked] : [];
  });
}

/** Empty cells are left out. A target with several values keeps them together, so the count of items is the count of records. */
function lookup(stage: Stage, field: Of<'lookup'>): Calculator {
  const linked = linkedThrough(stage, field);
  const target = stage.schema.fields.get(field.options.targetFieldId);
  if (!linked || !target) return () => failed(phrase('The field this lookup shows was deleted')) as StoredCell;
  // Nobody can choose a button. A field that became one shows nothing here any more: neither its old values nor the address.
  if (target.type === 'button') return () => [];
  return (record) => {
    const limit = new ListLimit();
    const items: LookupItem[] = [];
    try {
      for (const one of linked(record)) {
        const cell = cellOf(one, target);
        const value = target.type === 'lookup' ? innerValue(target, cell) : cell;
        if (isEmptyCell(value)) continue;
        for (const part of Array.isArray(value) ? value : [value]) limit.add(part);
        items.push({ recordId: one.id, value: value as LookupItem['value'] });
      }
      return items;
    } catch (error) { return asCell(error); }
  };
}
/** A lookup of a lookup shows the values at its end, not the records in between. */
function innerValue(target: Of<'lookup'>, cell: StoredCell): Scalar[] | CellError {
  if (isCellError(cell)) return cell as CellError;
  const broken = ((cell ?? []) as LookupItem[]).find((item) => isCellError(item.value));
  return broken ? broken.value as CellError : itemsOf(target, cell);
}

function rollup(stage: Stage, plan: Plan, field: Of<'rollup'>): Calculator {
  const compiled = plan.formulas.get(field.id);
  const linked = linkedThrough(stage, field);
  const target = stage.schema.fields.get(field.options.targetFieldId);
  if (!linked || !target || compiled === undefined || typeof compiled === 'string') return () => failed(typeof compiled === 'string' ? compiled : phrase('The link of this field was deleted'));
  const env = { nowMs: stage.nowMs, timeZone: field.options.timeZone };
  return (record) => {
    try {
      const limit = new ListLimit();
      const values = linked(record).map((one) => {
        const value = formulaValueOf(target, cellOf(one, target), stage.context);
        for (const part of Array.isArray(value) ? value : [value]) limit.add(part);
        return value;
      });
      return compiled.evaluate({ ...rowOf(stage, record), values }, env);
    } catch (error) { return asCell(error); }
  };
}
function formula(stage: Stage, plan: Plan, field: Of<'formula'>): Calculator {
  const compiled = plan.formulas.get(field.id);
  if (compiled === undefined || typeof compiled === 'string') return () => failed(compiled ?? phrase('This formula is missing'));
  return evaluator(stage, compiled, field.options.timeZone);
}
function evaluator(stage: Reading, compiled: CompiledFormula, timeZone: string): Calculator {
  const env = { nowMs: stage.nowMs, timeZone };
  return (record) => { try { return compiled.evaluate(rowOf(stage, record), env); } catch (error) { return asCell(error); } };
}
/** The address that a button of a page opens. It is worked out when somebody reads the record, and stored nowhere. */
export function addressCalculator(stage: Reading, compiled: CompiledFormula, timeZone: string): Calculator {
  const calculate = evaluator(stage, compiled, timeZone);
  return (record) => asAddress(calculate(record));
}
/** Only what is safe to open is ever stored. An empty text means that this record has nothing to open. */
function asAddress(result: StoredCell): StoredCell {
  if (isCellError(result) || isEmptyCell(result)) return result;
  if (typeof result === 'string' && result.trim() === '') return null;
  return (typeof result === 'string' ? safeAddress(result.trim()) : null) ?? failed(phrase('This is no address that a button can open. It has to begin with https://, http://, mailto: or tel:'));
}
/** A range error comes from a text or date that got too large. Anything else is a mistake of ours and must be seen. */
function asCell(error: unknown): CellError {
  if (error instanceof FormulaError) return failed(error.message, error.code);
  if (error instanceof RangeError) return failed(phrase('The result is too large'));
  throw error;
}

function rowOf(stage: Reading, record: StoredRecord): FormulaRow {
  return {
    recordId: record.id, createdMs: Date.parse(record.createdAt),
    value(id): FormulaValue {
      const field = stage.schema.fields.get(id);
      return field ? formulaValueOf(field, cellOf(record, field), stage.context) : null;
    },
    modifiedMs(ids) {
      if (ids === null) return Date.parse(record.modifiedAt);
      const times = ids.flatMap((id) => { const at = record.editedAt?.[id]; return at === undefined ? [] : [Date.parse(at)]; });
      return times.length > 0 ? Math.max(...times) : null;
    },
  };
}
