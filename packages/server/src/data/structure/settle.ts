import { AppError, isWorkedOut, leavesOf, operandProblemForField, phrase, workedAs } from '@toastable/shared';
import type { Field, FieldInput, FieldShape, FilterGroup, Id, ResultFormat, Said } from '@toastable/shared';
import { toStoredFormula, typedPosition } from '../../formula/rename.ts';
import { FormulaSyntaxError } from '../../formula/tokens.ts';
import type { Database } from '../../db/open.ts';
import { compileField } from '../calculation/plan.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';

export interface Settling {
  db: Database; schema: BaseSchema; tableId: Id<'table'>; id: Id<'field'>; before: Field | null;
  /** A field the person may read, by its ID. undefined also when it doesn't exist, so that nobody can tell the two apart. */
  seen(id: Id<'field'>): Field | undefined;
  /** Whether the person may open this table. */ opens(tableId: Id<'table'>): boolean;
}
type Options<T extends Field['type']> = Extract<Field, { type: T }>['options'];
const refuse = (problem: Said, ...path: (string | number)[]): never => { throw new AppError('invalidValue', problem, { path: ['options', ...path] }); };
/** The path ends with the first wrong character, counted from 0, so that the editor can show it. */
const refuseFormula = (error: FormulaSyntaxError, path: readonly string[], at: number): never => refuse(error.said, ...path, at);
/** Where the formula stands in the options. */
const placeIn = ({ type }: Pick<Field, 'type'>): string[] => (type === 'button' ? ['address', 'formula'] : ['formula']);

/** A request for a field as it is stored: names in formulas become IDs, and everything it refers to exists and fits. */
export function settleField(settling: Settling, input: Omit<FieldInput, 'default'>): Field {
  const { tableId, id } = settling;
  const field = { id, tableId, name: input.name, description: input.description, type: input.type, options: optionsFor(settling, input) } as Field;
  const worked = workedAs(field);
  if (worked.type === 'formula' || worked.type === 'rollup') {
    const typed = field.type === 'button' ? (input.options as { address: { formula: string } }).address : input.options as { formula: string };
    try {
      const { result } = compileField(worked, settling.seen);
      if (field.type === 'button' && result !== 'text') refuse(phrase('The formula of a button has to give a text with an address'), ...placeIn(field));
    } catch (error) {
      if (error instanceof FormulaSyntaxError) refuseFormula(error, placeIn(field), typedPosition(typed.formula, worked.options.formula, error.at));
      throw error;
    }
  }
  return field;
}

function optionsFor(settling: Settling, { type, options }: Pick<FieldInput, 'type' | 'options'>): unknown {
  const { schema, tableId, before, seen } = settling;
  switch (type) {
    case 'singleSelect': case 'multiSelect': {
      const list = (options as Options<'singleSelect'>).options;
      if (new Set(list.map((option) => option.id)).size < list.length) refuse(phrase('Two options have the same ID'), 'options');
      if (new Set(list.map((option) => option.name.trim().toLowerCase())).size < list.length) refuse(phrase('Two options have the same name'), 'options');
      return options;
    }
    case 'link': {
      const { tableId: target, single } = options as Pick<Options<'link'>, 'tableId' | 'single'>;
      if (!schema.tables.has(target) || !settling.opens(target)) refuse(phrase('This table does not exist'), 'tableId');
      const same = before?.type === 'link' && before.options.tableId === target ? before.options : null;
      return { tableId: target, reverseFieldId: same?.reverseFieldId ?? null, side: same?.side ?? 'from', single };
    }
    case 'lookup': case 'rollup': case 'count': {
      const given = options as Options<'lookup'> & { formula: string; timeZone?: string };
      const linked = linkedTable(settling, given.linkFieldId);
      const filter = settledFilter(settling, linked, given.filter);
      if (type === 'count') return { linkFieldId: given.linkFieldId, filter };
      const target = seen(given.targetFieldId);
      if (target?.tableId !== linked || target.type === 'button') refuse(phrase('This field is not in the linked table'), 'targetFieldId');
      const shared = { linkFieldId: given.linkFieldId, targetFieldId: given.targetFieldId, filter };
      return type === 'lookup' ? shared : { ...shared, ...formulaOptions(settling, given, new Set(['values'])) };
    }
    case 'formula': return formulaOptions(settling, options as { formula: string; timeZone?: string }, new Set());
    case 'modifiedTime': case 'modifiedBy': {
      const { watchedFieldIds } = options as Options<'modifiedBy'>;
      for (const id of watchedFieldIds ?? []) {
        const watched = seen(id);
        if (watched?.tableId !== tableId || watched.id === settling.id) refuse(phrase('This field is not in the table'), 'watchedFieldIds');
        if (watched && isWorkedOut(watched)) refuse(phrase('A calculated field is never edited, so it cannot be watched'), 'watchedFieldIds');
      }
      return options;
    }
    case 'button': {
      const { address, ...button } = options as Options<'button'>;
      const { automationId } = button;
      const found = automationId === null || prepared(settling.db, 'SELECT 1 FROM automations WHERE id = ? AND base_id = ? AND deleted_at IS NULL').get(automationId, schema.id);
      if (!found) refuse(phrase('This automation does not exist'), 'automationId');
      if (!address) return button;
      const { formula, timeZone } = formulaOptions(settling, address, new Set(), placeIn({ type }));
      return { ...button, address: { formula, timeZone } };
    }
    default: return options;
  }
}

function formulaOptions({ schema, tableId, before, seen }: Settling, given: { formula: string; timeZone?: string; format?: ResultFormat | null }, keep: ReadonlySet<string>, path = placeIn({ type: 'formula' })): Options<'formula'> {
  // Only fields the person can read have a name here.
  const named = (schema.tables.get(tableId)?.fields ?? []).flatMap((field) => seen(field.id) ?? []);
  const idOf = (text: string): Id<'field'> | null =>
    (named.find((field) => field.id === text || field.name === text) ?? named.find((field) => field.name.toLowerCase() === text.toLowerCase()))?.id ?? null;
  const was = before && workedAs(before);
  const old = was?.type === 'formula' || was?.type === 'rollup' ? was.options : null;
  const format = given.format === undefined ? old?.format : given.format;
  try {
    return { formula: toStoredFormula(given.formula, idOf, keep), result: old?.result ?? 'text', timeZone: given.timeZone ?? old?.timeZone ?? schema.timeZone, ...(format ? { format } : {}) };
  } catch (error) {
    if (error instanceof FormulaSyntaxError) return refuseFormula(error, path, error.at);
    throw error;
  }
}

function linkedTable({ seen, opens, tableId }: Settling, linkFieldId: Id<'field'>): Id<'table'> {
  const link = seen(linkFieldId);
  if (link?.type !== 'link' || link.tableId !== tableId || !opens(link.options.tableId)) return refuse(phrase('This is not a link field of this table'), 'linkFieldId');
  return link.options.tableId;
}
function settledFilter({ seen }: Settling, linked: Id<'table'>, filter: FilterGroup | null): FilterGroup | null {
  if (!filter || filter.items.length === 0) return null;
  const problem = filterProblem(filter, linked, seen);
  return problem ? refuse(problem, 'filter') : filter;
}

/** Why this filter can't be saved for the table, or null. */
export function filterProblem(filter: FilterGroup, tableId: Id<'table'>, seen: Settling['seen']): Said | null {
  for (const { fieldId, operator, value } of leavesOf(filter)) {
    const field = seen(fieldId);
    if (field?.tableId !== tableId) return phrase('The filter uses a field that is not in this table');
    const shape = shapeOf(field, seen);
    const problem = shape ? operandProblemForField(shape, operator, value) : phrase('This lookup shows a field that was deleted or that you cannot see');
    if (problem) return problem;
  }
  return null;
}
/** A lookup is checked like the field it shows. */
function shapeOf(field: Field, seen: Settling['seen'], depth = 0): FieldShape | null {
  if (field.type !== 'lookup') return { type: field.type, options: field.options };
  const target = depth < 20 ? seen(field.options.targetFieldId) : undefined;
  const shown = target && shapeOf(target, seen, depth + 1);
  return shown ? { type: field.type, options: field.options, target: shown } : null;
}
