import { isId } from '@sharetable/shared';
import type { Expression, Field, Id, Step, TriggerType } from '@sharetable/shared';
import { behaviourOf, shownField } from '../cells/context.ts';
import type { Reach } from './reach.ts';

/** What is known about a value before anything runs. Whoever isn't sure says "unknown", because a wrong objection would stop a good automation. */
export type Shape =
  | { is: 'unknown' | 'text' | 'number' | 'checkbox' | 'user' | 'option' | 'file' | 'date' }
  /** Always empty: a field of another table than the one the record is in. */ | { is: 'nothing' }
  | { is: 'record' | 'cells' | 'recordId'; tableId: Id<'table'> }
  /** What a field of this type reads as. */ | { is: 'cell'; field: Field }
  | { is: 'list'; of: Shape }
  | { is: 'object'; keys: ReadonlyMap<string, Shape> }
  | { is: 'fixed'; value: Extract<Expression, { k: 'value' }>['value'] };
export const UNKNOWN: Shape = { is: 'unknown' };
const [TEXT, NUMBER, CHECKBOX, DATE, USER]: Shape[] = [{ is: 'text' }, { is: 'number' }, { is: 'checkbox' }, { is: 'date' }, { is: 'user' }] as const;

/** Shapes of the trigger, of the steps before and of the items of repeating groups, by "trigger" or the ID of the step. */
export interface Known { values: ReadonlyMap<string, Shape>; items: ReadonlyMap<string, Shape> }

export function triggerShape(type: TriggerType | null, tableId: Id<'table'> | null): Shape {
  if (type === 'schedule') return object({ schedule: object({ plannedFor: DATE!, startedAt: DATE!, next: DATE! }) });
  return tableId ? { is: 'record', tableId } : UNKNOWN;
}
export function outputShape(step: Step, reach: Reach, known: Known): Shape {
  switch (step.type) {
    case 'createRecord': case 'updateRecord': return { is: 'record', tableId: step.tableId };
    case 'deleteRecord': return object({ id: { is: 'recordId', tableId: step.tableId } });
    case 'findRecords': return object({ records: { is: 'list', of: { is: 'record', tableId: step.tableId } } });
    case 'sortList': { const list = shapeOf(step.list, known, reach); return object({ items: list.is === 'list' ? list : UNKNOWN }); }
    case 'runScript': return object(Object.fromEntries(step.outputs.map(({ name, type }) => [name, type === 'string' ? TEXT! : type === 'number' ? NUMBER! : type === 'boolean' ? CHECKBOX! : UNKNOWN])));
    case 'sendEmail': return object({ sent: CHECKBOX!, count: NUMBER!, subject: TEXT! });
    case 'notify': return object({ sent: CHECKBOX!, count: NUMBER!, text: TEXT! });
    case 'repeat': return object({ processed: NUMBER! });
    case 'conditional': return object({ branch: NUMBER! });
  }
}
const object = (keys: Record<string, Shape>): Shape => ({ is: 'object', keys: new Map(Object.entries(keys)) });

export function shapeOf(expression: Expression, known: Known, reach: Reach): Shape {
  switch (expression.k) {
    case 'value': return { is: 'fixed', value: expression.value };
    case 'text': return TEXT!;
    case 'ref': return along(known.values.get(expression.from) ?? UNKNOWN, expression.path, reach);
    case 'item': return along(known.items.get(expression.loop) ?? UNKNOWN, expression.path, reach);
    case 'call': {
      const [first, ...rest] = expression.args;
      const given = first ? shapeOf(first, known, reach) : UNKNOWN;
      const path = (): string[] | null => (rest.every((arg) => arg.k === 'value' && arg.value !== null) ? rest.map((arg) => String((arg as { value: unknown }).value)) : null);
      switch (expression.fn) {
        case 'first': case 'last': return given.is === 'list' ? given.of : given;
        case 'map': { const keys = path(); return keys ? { is: 'list', of: along(itemOf(given), keys, reach) } : UNKNOWN; }
        case 'get': { const keys = path(); return keys ? along(given, keys, reach) : UNKNOWN; }
        case 'flatten': return given;
        case 'length': return NUMBER!;
        case 'runTime': case 'runTimeIn': return DATE!;
        case 'upperCase': case 'lowerCase': case 'capitalize': case 'trim': case 'nameOf': case 'toJson': return TEXT!;
      }
    }
  }
}
/** One item of a list, for a repeating group. A single value is a list of one. */
export const itemOf = (shape: Shape): Shape => (shape.is === 'list' ? shape.of : shape);

function along(start: Shape, path: readonly string[], reach: Reach): Shape {
  let shape = start;
  for (const key of path) {
    // A place in a list gives one of its items, and any other key goes to each item. Either way it is about the items from here.
    while (shape.is === 'list') { if (/^\d{1,9}$/.test(key)) break; shape = shape.of; }
    shape = shape.is === 'list' ? shape.of : inside(shape, key, reach);
  }
  return shape;
}
function inside(shape: Shape, key: string, reach: Reach): Shape {
  if (shape.is === 'object') return shape.keys.get(key) ?? UNKNOWN;
  if (shape.is === 'nothing') return shape;
  if (shape.is === 'cells') {
    const field = isId('field', key) ? reach.field(key) : undefined;
    return !field ? UNKNOWN : field.tableId === shape.tableId ? { is: 'cell', field } : { is: 'nothing' };
  }
  if (shape.is === 'cell') return insideCell(shape, key, reach);
  if (shape.is !== 'record') return UNKNOWN;
  switch (key) {
    case 'id': return { is: 'recordId', tableId: shape.tableId };
    case 'cells': return { is: 'cells', tableId: shape.tableId };
    case 'url': return TEXT!;
    case 'created': return CHECKBOX!;
    case 'actingUser': return USER!;
    default: return UNKNOWN;
  }
}
function insideCell(shape: Extract<Shape, { is: 'cell' }>, key: string, reach: Reach): Shape {
  const { field } = shape;
  if (/^\d{1,9}$/.test(key)) return shape;
  if (field.type === 'link' && key === 'id') return { is: 'recordId', tableId: field.options.tableId };
  if (field.type === 'lookup') return key === 'value' ? shape : UNKNOWN;
  return key === 'name' && shownField(field, { field: reach.field }) ? TEXT! : UNKNOWN;
}

type Kind = 'text' | 'number' | 'checkbox' | 'user' | 'option' | 'file' | 'date' | 'record' | 'recordId' | 'other';
/** What single values it consists of. Lists count like their items, because a list of one item fits wherever the item does. null: nobody can say. */
export function kindOf(shape: Shape, reach: Reach): { kind: Kind; /** For records. */ tableId?: Id<'table'> } | null {
  switch (shape.is) {
    case 'unknown': case 'fixed': case 'nothing': return null;
    case 'list': return kindOf(shape.of, reach);
    case 'object': case 'cells': return { kind: 'other' };
    case 'record': case 'recordId': return { kind: shape.is, tableId: shape.tableId };
    case 'cell': {
      const shown = shownField(shape.field, { field: reach.field });
      const behaviour = behaviourOf(shape.field, { field: reach.field });
      if (behaviour === 'link') return shown?.type === 'link' ? { kind: 'record', tableId: shown.options.tableId } : null;
      if (behaviour === 'none' || behaviour === 'list') return null;
      return { kind: behaviour === 'dateTime' ? 'date' : behaviour };
    }
    default: return { kind: shape.is };
  }
}
