import { leavesOf, phrase, workedAs } from '@toastable/shared';
import type { Field, FilterGroup, Id } from '@toastable/shared';
import { compileFormula } from '../../formula/compile.ts';
import type { CompiledFormula } from '../../formula/compile.ts';
import { FUNCTIONS } from '../../formula/functions/index.ts';
import { FormulaSyntaxError } from '../../formula/tokens.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { buildGraph, needsOf } from './dependencies.ts';
import type { FieldGraph, Need } from './dependencies.ts';
import { typeInfoOf } from './values.ts';

type Formula = Extract<Field, { type: 'formula' }>;
type Rollup = Extract<Field, { type: 'rollup' }>;

/** Everything about the computed fields of a base that doesn't depend on a record. */
export interface Plan {
  graph: FieldGraph;
  /** All fields, needed ones first. Fields on a circle need nothing, because they only show an error. */ order: readonly Id<'field'>[];
  /** Formulas and rollups. A text says why it can't be calculated, for example because a field is gone. */ formulas: ReadonlyMap<Id<'field'>, CompiledFormula | string>;
  /** Formulas that ask when the record was last edited, by table. */ onEdit: ReadonlyMap<Id<'table'>, readonly Id<'field'>[]>;
  /** Fields whose last edit some formula asks for. Only for these the record keeps the time. */ timed: ReadonlySet<Id<'field'>>;
  /** Fields whose value changes as time passes. */ clock: ReadonlyMap<Id<'field'>, ClockNeed>;
}
/** `zones`: at midnight there. `now`: all the time. */
export interface ClockNeed { now: boolean; zones: ReadonlySet<string> }

/** Throws a FormulaSyntaxError. Also used to check a formula before it is saved. */
export function compileField(field: Formula | Rollup, fieldOf: (id: Id<'field'>) => Field | undefined): CompiledFormula {
  const context = { field: fieldOf };
  if (field.type === 'formula') {
    // A formula reads its own record only. The other table is reached through lookups and rollups.
    const own = (id: Id<'field'>): Field | undefined => { const found = fieldOf(id); return found?.tableId === field.tableId ? found : undefined; };
    return compileFormula(field.options.formula, { functions: FUNCTIONS, field: (id) => { const found = own(id); return found && typeInfoOf(found, context); } });
  }
  const target = fieldOf(field.options.targetFieldId);
  if (!target) throw new FormulaSyntaxError(phrase('The field this rollup reads was deleted'), 0);
  const { type, items } = typeInfoOf(target, context);
  return compileFormula(field.options.formula, { functions: FUNCTIONS, field: () => undefined, values: { type: 'list', items: (type === 'list' ? items : type) ?? 'text' } });
}

const plans = new WeakMap<BaseSchema, Plan>();
/** Worked out once per version of the schema. */
export function planOf(schema: BaseSchema): Plan {
  let plan = plans.get(schema);
  if (!plan) plans.set(schema, plan = makePlan(schema));
  return plan;
}

function makePlan(schema: BaseSchema): Plan {
  const formulas = new Map<Id<'field'>, CompiledFormula | string>();
  const onEdit = new Map<Id<'table'>, Id<'field'>[]>();
  const timed = new Set<Id<'field'>>();
  const needs = new Map<Id<'field'>, readonly Need[]>();
  for (const one of schema.fields.values()) {
    const field = workedAs(one);
    const formula = field.type === 'formula' || field.type === 'rollup' ? compiled(field, schema) : null;
    if (formula !== null) formulas.set(field.id, formula);
    const known = formula !== null && typeof formula !== 'string' ? formula : null;
    needs.set(field.id, needsOf(field, known?.fieldIds ?? new Set(), (tableId) => schema.tables.get(tableId)?.primaryFieldId ?? null));
    if (!known?.modifiedOf) continue;
    onEdit.set(field.tableId, [...(onEdit.get(field.tableId) ?? []), field.id]);
    if (known.modifiedOf !== 'any') for (const id of known.modifiedOf) timed.add(id);
  }
  const graph = buildGraph(needs);
  const order = graph.circular.size === 0 ? graph.order : buildGraph(new Map([...needs].map(([id, list]) => [id, graph.circular.has(id) ? [] : list]))).order;
  const plan = { graph, order, formulas, onEdit, timed };
  return { ...plan, clock: new Map([...schema.fields.values()].flatMap((field) => { const need = clockNeedOf(workedAs(field), plan); return need ? [[field.id, need] as const] : []; })) };
}
function compiled(field: Formula | Rollup, schema: BaseSchema): CompiledFormula | string {
  try { return compileField(field, (id) => schema.fields.get(id)); } catch (error) {
    if (error instanceof FormulaSyntaxError) return error.message;
    throw error;
  }
}

function clockNeedOf(field: Field, plan: Pick<Plan, 'formulas'>): ClockNeed | null {
  const zones = new Set<string>();
  const formula = plan.formulas.get(field.id);
  const clock = formula === undefined || typeof formula === 'string' ? null : formula.clock;
  if (clock === 'day' && (field.type === 'formula' || field.type === 'rollup')) zones.add(field.options.timeZone);
  if (field.type === 'lookup' || field.type === 'rollup' || field.type === 'count') for (const zone of zonesIn(field.options.filter)) zones.add(zone);
  return clock === 'now' || zones.size > 0 ? { now: clock === 'now', zones } : null;
}
/** Conditions such as "is today" or "is within the next 7 days": the zones whose midnight changes them. */
export function zonesIn(filter: FilterGroup | null): string[] {
  return (filter ? leavesOf(filter) : []).flatMap(({ value }) => {
    if (typeof value !== 'object' || value === null || !('mode' in value) || value.mode === 'exactDate') return [];
    return [value.timeZone];
  });
}
