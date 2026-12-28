import { isGroup, isId } from '@sharetable/shared';
import type { Expression, Field, FilterGroup, FindGroup, Id, Operand, Operator, StepCondition, StepConditionGroup, StoredCell, StoredRecord } from '@sharetable/shared';
import { isCellError } from '../../data/cells/context.ts';
import { compileFilter } from '../../data/filter/compile.ts';
import type { BaseSchema } from '../../data/memory/schema.ts';
import { StepFailure } from './failures.ts';
import { asOperand, dateOperand } from './given.ts';
import type { Given } from './given.ts';
import { contextOf, entriesOf, textOf } from './text.ts';
import { evaluate, sourceOf } from './values.ts';
import type { Scope } from './values.ts';

const isFromStep = (value: unknown): value is { expr: Expression; timeZone: string | null } => typeof value === 'object' && value !== null && 'expr' in value;
const givenBy = (expression: Expression, scope: Scope): Given => ({ value: evaluate(expression, scope), source: sourceOf(expression, scope) });

/** The conditions of "find records" with their values filled in. */
export function filledFilter(group: FindGroup, tableId: Id<'table'>, scope: Scope): FilterGroup {
  return {
    match: group.match, items: group.items.map((item) => {
      if (isGroup(item)) return filledFilter(item, tableId, scope);
      const { fieldId, operator, value } = item;
      const field = scope.base.fields.get(fieldId);
      if (field?.tableId !== tableId) throw scope.missingField(fieldId);
      return { fieldId, operator, value: isFromStep(value) ? asOperand(field, operator, givenBy(value.expr, scope), value.timeZone ?? scope.base.timeZone, scope.base) : fixedOperand(field, operator, value, scope.base) };
    }),
  };
}

/** What the history shows of the conditions of a branch. */
type Checked = { match: 'all' | 'any'; holds: boolean; items: (Checked | { left: unknown; operator: Operator; value: unknown; holds: boolean })[] };
export function check(group: StepConditionGroup, scope: Scope, nowMs: number): Checked {
  const items = group.items.map((item) => (isGroup(item) ? check(item, scope, nowMs) : checkOne(item, scope, nowMs)));
  return { match: group.match, holds: group.match === 'all' ? items.every(({ holds }) => holds) : items.some(({ holds }) => holds), items };
}

/**
 * The left side can be any value. It becomes the cell of an invented field that behaves like it, and the filter of views and triggers
 * decides. So "is", "contains" or "is before today" mean the same everywhere.
 */
function checkOne({ left, operator, value }: StepCondition, scope: Scope, nowMs: number): { left: unknown; operator: Operator; value: unknown; holds: boolean } {
  const { base } = scope;
  const given = givenBy(left, scope);
  const right = isFromStep(value) ? givenBy(value.expr, scope) : null;
  const plain = right ? right.value : value;
  const { field, cell } = asCell(given, operator, plain, base);
  const operand = right ? asOperand(field, operator, right, (value as { timeZone: string | null }).timeZone ?? base.timeZone, base) : fixedOperand(field, operator, value as Operand | undefined, base);
  const filter: FilterGroup = { match: 'all', items: [{ fieldId: field.id, operator, value: operand }] };
  const files = new Map(entriesOf(given.value).filter(isFile).map((file) => [file.id, { filename: file.filename, mediaType: file.type, size: 0 }]));
  const context = { ...contextOf(base), field: (id: Id<'field'>) => (id === field.id ? field : undefined), file: (id: string) => files.get(id), userId: null, usersInMyGroups: new Set<Id<'user'>>(), nowMs };
  return { left: given.value, operator, value: plain ?? null, holds: compileFilter(filter, context)({ cells: { [field.id]: cell } } as unknown as StoredRecord) };
}
/** A fixed right side fits already, except that the name of an option or a number written as text can stand for the thing itself. */
const fixedOperand = (field: Field, operator: Operator, value: Operand | undefined, base: BaseSchema): Operand | undefined =>
  (value === undefined || (typeof value === 'object' && !Array.isArray(value)) ? value : asOperand(field, operator, { value, source: undefined }, base.timeZone, base));

const isFile = (entry: unknown): entry is { id: string; filename: string; type: string } => typeof entry === 'object' && entry !== null && 'filename' in entry && 'id' in entry;
const isDate = (entry: unknown): boolean => dateOperand(entry, 'UTC') !== null;
const ORDER: ReadonlySet<Operator> = new Set(['lt', 'lte', 'gt', 'gte']);
const WITH_TEXT: ReadonlySet<Operator> = new Set(['contains', 'doesNotContain']);

/** `right` helps to tell a date from a text and a number from its digits. */
function asCell({ value, source }: Given, operator: Operator, right: unknown, base: BaseSchema): { field: Field; cell: StoredCell } {
  const entries = entriesOf(value);
  const invented = (type: Field['type'], options: unknown = {}): Field => ({ id: 'fldLeft', tableId: 'tblLeft', name: source?.name ?? 'a value from a step', description: '', type, options }) as Field;
  const result = (kind: 'text' | 'number' | 'checkbox' | 'dateTime' | 'list', cell: unknown): { field: Field; cell: StoredCell } =>
    ({ field: invented('formula', { formula: '', result: kind, timeZone: base.timeZone }), cell: cell as StoredCell });
  const broken = entries.find(isCellError);
  if (broken) return result('text', broken);
  if (WITH_TEXT.has(operator)) return result('text', textOf(value, source, base));
  if (entries.some(isFile)) return { field: invented('attachment'), cell: entries.filter(isFile).map((file) => file.id) as StoredCell };
  // An empty list, text or cell is just empty. For yes or no it counts as no, like a checkbox.
  if (entries.length === 0) return typeof right === 'boolean' ? result('checkbox', null) : result(ORDER.has(operator) ? 'number' : 'text', null);
  const [first] = entries;
  if (typeof first === 'object') {
    const things = entries.filter((entry): entry is { id: string; name?: unknown } => typeof entry === 'object' && entry !== null && 'id' in entry);
    const ids = things.map(({ id }) => id) as StoredCell;
    if (isId('option', things[0]?.id)) return { field: invented('multiSelect', { options: things.map(({ id, name }) => ({ id, name: String(name), color: '' })) }), cell: ids };
    if (isId('user', things[0]?.id)) return { field: invented('multiUser'), cell: ids };
    if (things.length > 0) return { field: invented('link', { tableId: 'tblLeft', reverseFieldId: null, side: 'from', single: false }), cell: ids };
    throw new StepFailure('A condition cannot compare a whole object. Choose one of its values.');
  }
  if (typeof right === 'boolean') return result('checkbox', first);
  const compared = entriesOf(right);
  const byDate = operator === 'isWithin' || (typeof right === 'object' && right !== null && 'mode' in right) || (compared.length > 0 && compared.every(isDate));
  if (byDate && ['is', 'isNot', 'isWithin', ...ORDER].includes(operator)) return result('dateTime', entries.filter(isDate));
  if (typeof first === 'number' || ORDER.has(operator)) return result('number', entries.map(Number).filter(Number.isFinite));
  if (['is', 'isNot'].includes(operator) || operator === 'isEmpty' || operator === 'isNotEmpty') return result('text', entries.length === 1 ? first : entries);
  return result('list', entries.map(String));
}
