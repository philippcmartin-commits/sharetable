import { isWorkedOut, t } from '@toastable/shared';
import type { Field, Id } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import type { Gate } from '../gate.ts';
import type { Need } from '../calculation/dependencies.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { limitsOn, needSources, readInFull, readsOf, sourcesOf } from './reach.ts';
import type { Sources } from './reach.ts';

/** Worked out once and kept for everyone, unlike a lookup or a link. The time of the last change can tell of links that someone can't see. */
const isStored = (field: Field): boolean => field.type === 'modifiedTime' || field.type === 'modifiedBy' || (isWorkedOut(field) && field.type !== 'lookup');
interface Above {
  /** Restored fields, which the gate doesn't know yet. */ fresh?: ReadonlySet<Id<'field'>>;
  /** Only the names that links show are different, not the records they lead to. */ onlyNames?: boolean;
}
const nothing = (): Sources => ({ fields: new Set(), tables: new Set() });
/** Whether anything was new. */
function add(to: Sources, { fields, tables }: Sources): boolean {
  const before = to.fields.size + to.tables.size;
  fields.forEach((one) => to.fields.add(one));
  tables.forEach((one) => to.tables.add(one));
  return to.fields.size + to.tables.size > before;
}

/** What lies between the changed fields and each one above them, these included. Fields can stand on a circle, so it goes on until nothing is new. */
function waysUp(schema: BaseSchema, changed: ReadonlySet<Id<'field'>>, onlyNames: boolean): (field: Field, need: Need, cut?: boolean) => Sources | null {
  const users = new Map<Id<'field'>, { field: Field; need: Need }[]>();
  for (const field of schema.fields.values()) for (const need of readsOf(schema, field)) users.set(need.fieldId, [...(users.get(need.fieldId) ?? []), { field, need }]);
  const ways = new Map<Id<'field'>, Sources>();
  /** The part of a way that comes in through one of the fields that `field` reads. `cut`: the records behind the link are cut for each reader. */
  const through = (field: Field, { fieldId, through: link }: Need, cut = false): Sources | null => {
    const below = ways.get(fieldId);
    const target = schema.fields.get(fieldId);
    if (!below || !target || (onlyNames && link === null && field.type !== 'formula')) return null;
    const found = nothing();
    add(found, below);
    if (link !== null && !cut) { if (schema.fields.has(link)) found.fields.add(link); found.tables.add(target.tableId); }
    return found;
  };
  const open: Id<'field'>[] = [];
  for (const id of changed) {
    const way = nothing();
    readInFull(schema, id, way);
    ways.set(id, way);
    open.push(id);
  }
  for (let id = open.pop(); id; id = open.pop()) {
    for (const { field, need } of users.get(id) ?? []) {
      const found = through(field, need);
      if (!found) continue;
      found.fields.add(field.id);
      const way = ways.get(field.id) ?? nothing();
      if (add(way, found)) open.push(field.id);
      ways.set(field.id, way);
    }
  }
  return through;
}

/**
 * These fields have another content now. Every stored result above them takes it in, for all records it reads, so the person needs sight of
 * everything on the way up to it. Checking the changed field alone is not enough: a lookup reveals nothing, but the formula on it does.
 * This also counts for results that the person can't see, because they may meet them again in a lookup elsewhere.
 * The answer warns someone who sees everything that others may not.
 */
export function needAbove(db: Database, gate: Gate, schema: BaseSchema, changed: ReadonlySet<Id<'field'>>, { fresh = new Set(), onlyNames = false }: Above = {}): string[] {
  const through = waysUp(schema, changed, onlyNames);
  const all = nothing();
  for (const field of schema.fields.values()) {
    // A lookup itself is cut for each reader. Its conditions are not, and which records it shows tells how they turned out.
    const isLookup = field.type === 'lookup';
    const kept = isLookup ? readsOf(schema, field).slice(2) : isStored(field) ? readsOf(schema, field) : [];
    for (const need of kept) {
      const found = through(field, need, isLookup);
      if (!found) continue;
      needSources(gate, schema, found, fresh);
      add(all, found);
    }
  }
  return warningsAbove(db, all);
}
function warningsAbove(db: Database, sources: Sources): string[] {
  const { fields, tables } = limitsOn(db, sources);
  return fields || tables ? [t('Calculated fields that build on this one now draw on something that some people cannot see. They may learn it there.')] : [];
}

/**
 * For fields that come back from the trash. Meanwhile someone can have changed what they read, so they are checked as if they were saved now.
 * `whole`: a table that comes back with them. Nobody could change anything inside it.
 */
export function needRestorable(db: Database, gate: Gate, schema: BaseSchema, back: ReadonlySet<Id<'field'>>, whole?: Id<'table'>): string[] {
  const fresh = whole ? new Set<Id<'field'>>() : back;
  for (const id of back) {
    const field = schema.fields.get(id);
    if (!field || !(isStored(field) || field.type === 'lookup')) continue;
    const { fields, tables } = sourcesOf(schema, field);
    // What is still in the trash gives nothing yet. When it comes back, `needAbove` finds this field.
    const outside = [...fields].filter((one) => schema.fields.has(one) && schema.fields.get(one)?.tableId !== whole);
    needSources(gate, schema, { fields: new Set(outside), tables: new Set([...tables].filter((one) => one !== whole)) }, fresh);
  }
  return needAbove(db, gate, schema, back, { fresh });
}
