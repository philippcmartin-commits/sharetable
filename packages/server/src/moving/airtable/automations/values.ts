import { FUNCTIONS, phrase } from '@sharetable/shared';
import type { Expression, FunctionName } from '@sharetable/shared';
import type { PlannedField } from '../fields/planned.ts';
import type { PlannedTable } from '../plan.ts';
import { idFor } from '../ids.ts';
import { at, isLoose, listAt, textAt } from '../loose.ts';
import { NoCounterpart } from './names.ts';
import type { Names, Source } from './names.ts';

const isFunction = (name: string): name is FunctionName => (FUNCTIONS as readonly string[]).includes(name);
/** The deepest that somebody could want to read. */
const DEEPEST = 20;

/** A value of a setting as one of ours. Throws `NoCounterpart`. */
export function expressionOf(value: unknown, names: Names, depth = 0): Expression {
  if (depth > DEEPEST) throw new NoCounterpart(phrase('It is nested too deep'));
  const inside = (one: unknown): Expression => expressionOf(one, names, depth + 1);
  if (value === null || typeof value === 'number' || typeof value === 'boolean') return { k: 'value', value };
  if (typeof value === 'string') return { k: 'value', value };
  if (Array.isArray(value)) return joined(value.map(inside), ', ');
  if (at(value, '$ref') !== undefined) return refOf(value, names).expression;
  const template = at(value, 'template');
  if (Array.isArray(template)) return joined(template.map(inside), '');
  const fn = textAt(value, 'fn') ?? textAt(value, '$fn');
  if (fn !== undefined) {
    if (!isFunction(fn)) throw new NoCounterpart(phrase('The function “{name}” doesn’t exist here', { name: fn.slice(0, 60) }));
    const args = at(value, 'args') ?? at(value, 'arguments') ?? at(value, 'input');
    return { k: 'call', fn, args: (Array.isArray(args) ? args : args === undefined ? [] : [args]).map(inside) };
  }
  if (Array.isArray(at(value, 'tuple'))) return joined(listAt(value, 'tuple').map(inside), ', ');
  const object = isLoose(at(value, 'obj')) ? at(value, 'obj') : value;
  // `{ id: "sel…" }` for an option, a person or a record.
  if (at(object, 'id') !== undefined) return inside(at(object, 'id'));
  throw new NoCounterpart(phrase('This program doesn’t know this form of a value'));
}
/** One part alone keeps its type, several become a text. Fixed texts stay a list, because a name can have a comma in it. */
function joined(parts: readonly Expression[], between: string): Expression {
  const [first] = parts;
  if (!first) return { k: 'value', value: null };
  if (parts.length === 1) return first;
  const fixed = parts.flatMap((part) => (part.k === 'value' && typeof part.value === 'string' ? [part.value] : []));
  if (fixed.length === parts.length) return { k: 'value', value: between === '' ? fixed.join('') : fixed };
  return { k: 'text', parts: between === '' ? [...parts] : parts.flatMap((part, index): Expression[] => (index === 0 ? [part] : [{ k: 'value', value: between }, part])) };
}

/** What stands behind a reference. `field`: the field whose value it is. */
export function refOf(value: unknown, names: Names): { expression: Expression; field: PlannedField | null; source: Source } {
  const key = textAt(value, '$ref') ?? '';
  const source = names.source(key);
  if (!source || source.gives === 'nothing') throw new NoCounterpart(phrase('It uses a value of a step that is not there'));
  const path = listAt(value, 'path').map((part) => (typeof part === 'number' ? String(part) : part));
  if (!path.every((part) => typeof part === 'string')) throw new NoCounterpart(phrase('This program doesn’t know this form of a value'));
  switch (source.gives) {
    case 'values': return { expression: { k: 'ref', from: source.step, path: [...path] }, field: null, source };
    case 'record': return { ...inRecord(path, source.table, names, (own) => ({ k: 'ref', from: source.step, path: own })), source };
    case 'records': return { expression: { k: 'ref', from: source.step, path: path.length === 0 ? ['records'] : inList(path, 'records') }, field: null, source };
    case 'sorted': return { expression: { k: 'ref', from: source.step, path: path.length === 0 ? ['items'] : inList(path, 'items') }, field: null, source };
    case 'item': {
      const rest = ['item', 'currentItem', 'current'].includes(path[0] ?? '') ? path.slice(1) : path;
      const make = (own: string[]): Expression => ({ k: 'item', loop: source.step, path: own });
      return { ...(source.isRecord && rest.length > 0 ? inRecord(rest, source.table, names, make) : { expression: make(rest), field: null }), source };
    }
  }
}
const LISTS: ReadonlySet<string> = new Set(['records', 'items', 'sortedItems', 'sorted', 'list', 'results']);
function inList(path: readonly string[], own: string): string[] {
  if (path.length === 1 && LISTS.has(path[0] ?? '')) return [own];
  throw new NoCounterpart(phrase('It uses something of a list that isn’t there in this form'));
}
const CELLS: ReadonlySet<string> = new Set(['cellValuesByFieldId', 'fields', 'cells']);
const ACTORS: ReadonlySet<string> = new Set(['actingUser', 'triggeredBy', 'triggeringUser', 'user', 'collaborator']);
function inRecord(path: readonly string[], table: PlannedTable | null, names: Names, make: (path: string[]) => Expression): { expression: Expression; field: PlannedField | null } {
  const [first = 'id', second, ...rest] = path;
  if (first === 'id' || first === 'recordId') return { expression: make(['id']), field: null };
  if (first === 'url' || first === 'recordUrl') return { expression: make(['url']), field: null };
  if (ACTORS.has(first)) return { expression: make(['actingUser', ...path.slice(1)]), field: null };
  if (first === 'comment') return { expression: make([...path]), field: null };
  const id = first === 'name' ? table?.there.primaryFieldId : CELLS.has(first) ? second : undefined;
  const field = names.field(id);
  if (id === undefined || !field) throw new NoCounterpart(id === undefined ? phrase('It uses something of a record that isn’t there in this form') : phrase('It uses a field that isn’t there'));
  return { expression: make(['cells', idFor('field', id), ...(first === 'name' ? [] : rest)]), field };
}

/** A fixed value, for places that take no other. */
export function fixedIn(value: unknown, depth = 0): unknown {
  if (depth > DEEPEST) return undefined;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) { const all = value.map((one) => fixedIn(one, depth + 1)); return all.includes(undefined) ? undefined : all; }
  const template = at(value, 'template') ?? at(value, 'tuple');
  if (Array.isArray(template)) { const all = fixedIn(template, depth + 1); return Array.isArray(all) && all.length === 1 ? (all[0] as unknown) : at(value, 'tuple') ? all : undefined; }
  if (at(value, 'obj') !== undefined) return fixedIn(at(value, 'obj'), depth + 1);
  return at(value, '$ref') !== undefined || at(value, 'fn') !== undefined ? undefined : value;
}
/** A table, view or field that a setting names. */
export function idIn(value: unknown, ...keys: readonly string[]): string | undefined {
  for (const key of keys) { const found = fixedIn(at(value, key)); const id = typeof found === 'string' ? found : textAt(found, 'id'); if (id !== undefined) return id; }
  return undefined;
}
