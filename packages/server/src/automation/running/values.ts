import { isId } from '@sharetable/shared';
import type { Expression, Field, FunctionName, Id, TriggerData } from '@sharetable/shared';
import { isCellError } from '../../data/cells/context.ts';
import type { BaseSchema } from '../../data/memory/schema.ts';
import { zoned } from '../../time/zones.ts';
import { StepFailure } from './failures.ts';
import { entriesOf, limited, textOf } from './text.ts';

/** What the settings of a step can use. */
export interface Scope {
  readonly trigger: TriggerData;
  /** Outputs of the steps that ran before, by step. */ readonly steps: ReadonlyMap<string, unknown>;
  /** The current item of each repeating group around the step. */ readonly items: ReadonlyMap<string, unknown>;
  /** What gives the list of each of these groups. */ readonly lists: ReadonlyMap<string, Expression>;
  /** Start of the run. */ readonly startedMs: number;
  /** As it is now. */ readonly base: BaseSchema;
  /** The error for a field that is not in the base any more. */ missingField(id: Id<'field'>): Error;
}

export function evaluate(expression: Expression, scope: Scope): unknown {
  switch (expression.k) {
    case 'value': return expression.value;
    case 'item': {
      if (!scope.items.has(expression.loop)) throw new StepFailure('The list of the repeating group has no item to use.');
      return valueAt(scope.items.get(expression.loop), expression.path, scope);
    }
    case 'ref': {
      if (expression.from === 'trigger') return valueAt(scope.trigger, expression.path, scope);
      if (!scope.steps.has(expression.from)) throw new StepFailure('A step before this one has no result yet. Test the whole automation first.');
      return valueAt(scope.steps.get(expression.from), expression.path, scope);
    }
    case 'text': return limited(expression.parts.map((part) => writtenOut(evaluate(part, scope), sourceOf(part, scope), scope.base)).join(''));
    case 'call': return FUNCTIONS[expression.fn](expression.args.map((arg) => evaluate(arg, scope)), { scope, args: expression.args });
  }
}

/** Follows the path into the value. A list is asked for a place ("0"), or each of its items for the rest of the path. What isn't there is null. */
export function valueAt(value: unknown, path: readonly string[], scope: Scope): unknown {
  let current = value;
  for (const [index, key] of path.entries()) {
    if (typeof current !== 'object' || current === null) return null;
    if (Array.isArray(current)) {
      if (!/^\d{1,9}$/.test(key)) return current.map((one) => valueAt(one, path.slice(index), scope));
      current = current[Number(key)] as unknown;
    } else if (Object.hasOwn(current, key)) current = (current as Record<string, unknown>)[key];
    else if (isId('field', key) && !scope.base.fields.has(key)) throw scope.missingField(key);
    else return null;
  }
  return current ?? null;
}

/** The field whose cells these values are. Texts, conditions and sorting then treat them as that field does. */
export function sourceOf(expression: Expression, scope: Scope): Field | undefined {
  if (expression.k === 'ref') return fieldAtEnd(expression.path, scope.base);
  if (expression.k === 'item') return sourceInside(scope.lists.get(expression.loop), expression.path, scope);
  if (expression.k !== 'call') return undefined;
  const [first, ...rest] = expression.args;
  if (first && ['first', 'last', 'flatten'].includes(expression.fn)) return sourceOf(first, scope);
  return expression.fn === 'map' || expression.fn === 'get' ? sourceInside(first, rest.map((arg) => (arg.k === 'value' ? String(arg.value) : '')), scope) : undefined;
}
/** An entry of a list belongs to the same field as the list, and so does the value of an entry of a lookup. */
const isEntry = (key: string): boolean => key === 'value' || /^\d+$/.test(key);
const sourceInside = (whole: Expression | undefined, path: readonly string[], scope: Scope): Field | undefined =>
  (path.every(isEntry) ? whole && sourceOf(whole, scope) : fieldAtEnd(path, scope.base));
export function fieldAtEnd(path: readonly string[], base: BaseSchema): Field | undefined {
  const end = path.findLastIndex((key) => !isEntry(key));
  return path[end - 1] === 'cells' ? base.fields.get(path[end] as Id<'field'>) : undefined;
}

interface Call { scope: Scope; args: readonly Expression[] }
type Work = (values: readonly unknown[], call: Call) => unknown;
/** A single value is a list of one, and nothing, also an empty text, is an empty list. */
export const listOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : value === null || value === undefined || value === '' ? [] : [value]);
/** As a part of a text. A text with "#ERROR" in it would be saved or sent without anybody noticing. */
function writtenOut(value: unknown, source: Field | undefined, base: BaseSchema): string {
  const broken = entriesOf(value).find(isCellError);
  if (broken) throw new StepFailure(`A text cannot be made, because a value in it comes from a formula with an error (${broken.message}).`);
  return textOf(value, source, base);
}
/** Texts are changed, and each text of a list. */
const onTexts = (change: (text: string) => string): Work => ([value], { scope, args: [arg] }) => {
  const source = arg && sourceOf(arg, scope);
  return Array.isArray(value) ? value.map((one) => change(writtenOut(one, source, scope.base))) : change(writtenOut(value, source, scope.base));
};
const pathIn = (values: readonly unknown[], { scope }: Call): string[] => values.slice(1).map((key) => textOf(key, undefined, scope.base));

/** One entry for each function people can choose. A new one is an entry here and a name in `packages/shared/src/automation/expressions.ts`. */
const FUNCTIONS: Record<FunctionName, Work> = {
  first: ([list]) => listOf(list)[0] ?? null,
  last: ([list]) => listOf(list).at(-1) ?? null,
  /** The value at a path in each item: map(records, "cells", field). */
  map: (values, call) => { const path = pathIn(values, call); return listOf(values[0]).map((item) => valueAt(item, path, call.scope)); },
  /** One list out of lists in lists, without blanks. A lookup gives its values. */
  flatten: ([list]) => entriesOf(list),
  length: ([value]) => (typeof value === 'string' ? value.length : listOf(value).length),
  upperCase: onTexts((text) => text.toUpperCase()),
  lowerCase: onTexts((text) => text.toLowerCase()),
  capitalize: onTexts((text) => text.slice(0, 1).toUpperCase() + text.slice(1)),
  trim: onTexts((text) => text.trim()),
  get: (values, call) => valueAt(values[0], pathIn(values, call), call.scope),
  runTime: (_, { scope }) => new Date(scope.startedMs).toISOString(),
  /** With the clock and the difference of the zone, so it is the right moment and, for a date, the right day: 2026-12-25T11:00:00+01:00. */
  runTimeIn: ([zone], { scope }) => {
    try { return zoned(scope.startedMs, String(zone)).toString({ timeZoneName: 'never', smallestUnit: 'second' }); } catch { throw new StepFailure('This time zone is not known. Choose one from the list, for example Europe/Berlin.'); }
  },
  nameOf: ([id], { scope: { base, missingField } }) => {
    const name = base.fields.get(id as Id<'field'>)?.name ?? base.tables.get(id as Id<'table'>)?.name;
    if (name === undefined) throw isId('field', id) ? missingField(id) : new StepFailure('The table whose name this step uses was deleted.');
    return name;
  },
  toJson: ([value]) => limited(JSON.stringify(value ?? null)),
};
