import type { Door, Id, Permission, Scope } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { BaseSchema } from '../memory/schema.ts';
import type { RecordStore } from '../records/store.ts';
import { missing } from '../structure/request.ts';
import { isReadable } from '../structure/reach.ts';
import type { Look } from './fits.ts';

/** One person and the interfaces of one base. That they may read or build this one has been checked by the route. */
export interface PageRequest {
  store: RecordStore; baseId: Id<'base'>;
  /** Through the base: what the person has without any page. */ gate: Gate;
  /** The same person through a page. */ gateAt(door: Door): Gate;
  may(permission: Permission, scope: Scope): boolean;
  /** Whether they give roles there. Missing: nobody asks. */ mayGive?(scope: Scope): boolean;
}
export function schemaOf({ store, baseId }: Pick<PageRequest, 'store' | 'baseId'>): BaseSchema {
  const schema = store.memory.schema(baseId);
  if (!schema) throw missing();
  return schema;
}
/** Whoever reads a page learns nothing from it about fields that a rule hides. That is cut elsewhere; here only what is gone counts. */
export const lookOfAll = (schema: BaseSchema): Look => { const field: Look['field'] = (id) => schema.fields.get(id); return { seen: field, field }; };
export const lookThrough = (gate: Gate, schema: BaseSchema): Look => ({ field: (id) => schema.fields.get(id), seen: (id) => (isReadable(gate, schema, id) ? schema.fields.get(id) : undefined) });
