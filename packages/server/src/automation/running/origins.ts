import { isId } from '@sharetable/shared';
import type { AutomationDefinition, Expression, Id, Step } from '@sharetable/shared';
import type { Origin } from '../../data/notifications/messageParts.ts';
import { evaluate } from './values.ts';
import type { Scope } from './values.ts';

/** More records than this behind one value, and nobody reads it. */
const MOST = 1000;
class Found {
  readonly records = new Set<Id<'record'>>(); readonly fields = new Set<Id<'field'>>(); readonly links = new Set<Id<'record'>>(); readonly named = new Set<Id<'field'> | Id<'table'>>();
  hasPerson = false;
  get origin(): Origin {
    const { records, fields, links, named, hasPerson } = this;
    return { records: [...records], fields: [...fields], links: [...links].filter((id) => !records.has(id)), named: [...named], hasPerson, isTooMuch: records.size + links.size > MOST };
  }
}

/**
 * Which records and fields a value comes from, so that a person who is told of it only reads what they may see. When in doubt it names more, never less.
 * What a script gives has no origin that anybody could know: whoever writes the script decides about it.
 */
export function originOf(expression: Expression, scope: Scope, steps: AutomationDefinition['steps']): Origin {
  const found = new Found();
  trace(expression, []);
  return found.origin;

  /** `path`: what is taken out of the value afterwards. */
  function trace(one: Expression, path: readonly string[]): void {
    switch (one.k) {
      case 'value': return;
      case 'text': for (const part of one.parts) trace(part, []); return;
      case 'item': {
        const item = scope.items.get(one.loop);
        const list = scope.lists.get(one.loop);
        // A record says by itself what it is. Anything else comes from wherever the list does.
        if (!isRecord(item) && list) trace(list, []);
        follow(item, [...one.path, ...path]);
        return;
      }
      case 'ref': {
        if (one.from === 'trigger') { const { id } = scope.trigger; if (id) found.records.add(id); follow(scope.trigger, [...one.path, ...path]); return; }
        for (const inside of passedOn(stepIn(steps, one.from))) trace(inside, []);
        follow(scope.steps.get(one.from), [...one.path, ...path]);
        return;
      }
      case 'call': {
        const [first, ...rest] = one.args;
        if (one.fn === 'nameOf') { if (first) named(evaluate(first, scope)); return; }
        if (one.fn === 'map' || one.fn === 'get') {
          for (const arg of rest) trace(arg, []);
          if (first) trace(first, [...rest.map((arg) => String(evaluate(arg, scope))), ...path]);
          return;
        }
        if (first && (one.fn === 'first' || one.fn === 'last')) {
          const value = evaluate(one, scope);
          if (isRecord(value)) follow(value, path); else trace(first, path);
          return;
        }
        if (first && one.fn === 'flatten') { trace(first, path); return; }
        for (const arg of one.args) trace(arg, []);
      }
    }
  }
  function follow(value: unknown, path: readonly string[]): void {
    if (typeof value !== 'object' || value === null) return;
    const [key, ...rest] = path;
    if (isRecord(value)) found.records.add(value.id);
    if (key === undefined) { everythingIn(value); return; }
    if (Array.isArray(value)) { if (/^\d{1,9}$/.test(key)) follow(value[Number(key)], rest); else for (const one of value) follow(one, path); return; }
    if (isId('field', key)) found.fields.add(key);
    if (key === 'actingUser') found.hasPerson = true;
    // The name of a linked record, and a value looked up in it.
    linked(value);
    if (Object.hasOwn(value, key)) follow((value as Record<string, unknown>)[key], rest);
  }
  /** Whole values, as they become text: a record with all its fields, links with their names. */
  function everythingIn(value: unknown): void {
    if (Array.isArray(value)) { for (const one of value) everythingIn(one); return; }
    if (typeof value !== 'object' || value === null) return;
    if (isRecord(value)) found.records.add(value.id); else linked(value);
    for (const [key, inside] of Object.entries(value)) {
      if (isId('field', key)) found.fields.add(key);
      if (key === 'actingUser') found.hasPerson = true;
      everythingIn(inside);
    }
  }
  function linked(value: object): void {
    if (isRecord(value)) return;
    if ('id' in value && isId('record', value.id)) found.links.add(value.id);
    if ('linkedRecordId' in value && isId('record', value.linkedRecordId)) found.links.add(value.linkedRecordId);
  }
  function named(value: unknown): void { if (isId('field', value) || isId('table', value)) found.named.add(value); }
}
const isRecord = (value: unknown): value is { id: Id<'record'>; cells: object } => typeof value === 'object' && value !== null && 'cells' in value && 'id' in value && isId('record', value.id);

/** Steps whose result is only what they were given, in another order or as a text. */
function passedOn(step: Step | undefined): Expression[] {
  switch (step?.type) {
    case 'sortList': return [step.list];
    case 'notify': return [step.text];
    case 'sendEmail': return [step.subject, step.text, step.to, ...(step.cc ? [step.cc] : []), ...(step.replyTo ? [step.replyTo] : [])];
    default: return [];
  }
}
function stepIn(steps: readonly Step[], id: string): Step | undefined {
  for (const step of steps) {
    if (step.id === id) return step;
    const inside = step.type === 'repeat' ? stepIn(step.steps, id) : step.type === 'conditional' ? step.branches.map((branch) => stepIn(branch.steps, id)).find((one) => one !== undefined) : undefined;
    if (inside) return inside;
  }
  return undefined;
}
