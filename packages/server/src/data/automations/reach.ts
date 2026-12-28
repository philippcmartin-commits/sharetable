import type { Field, Id, Permission } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { BaseSchema, TableSchema } from '../memory/schema.ts';
import { isReadable } from '../structure/reach.ts';

/** What an automation may use. Someone who can't use a thing gets the same answer as if it were gone. */
export interface Reach {
  /** null: nobody asks. */ readonly userId: Id<'user'> | null;
  table(id: Id<'table'>): TableSchema | undefined;
  field(id: Id<'field'>): Field | undefined;
  may(tableId: Id<'table'>, permission: Permission): boolean;
  /** Whether they can be chosen by name. */ person(id: Id<'user'>): boolean;
  /** Only for a field that `field` gives. */ edits(field: Field): boolean;
}

/** For automations that run: they may do everything in their base. */
export const wholeBase = (schema: BaseSchema): Reach => ({ userId: null, table: (id) => schema.tables.get(id), field: (id) => schema.fields.get(id), may: () => true, person: () => true, edits: () => true });

/**
 * For whoever builds one. An automation has no rules of its own, so nobody may give it work with something they can't see or change themselves.
 * It reads every record of a table: whoever sees only some of them can't use the table.
 */
export function reachOf(gate: Gate, schema: BaseSchema): Reach {
  const opens = (id: Id<'table'>): boolean => { const access = gate.table(id); return access.permissions.has('record.read') && access.recordFilters === null; };
  return {
    userId: gate.userId,
    table: (id) => (opens(id) ? schema.tables.get(id) : undefined),
    field(id) { const field = schema.fields.get(id); return field && opens(field.tableId) && isReadable(gate, schema, id) ? field : undefined; },
    person: (id) => gate.mayName(id, schema.id),
    may: (tableId, permission) => gate.table(tableId).permissions.has(permission),
    edits: (field) => gate.table(field.tableId).fields.get(field.id) === 'editable',
  };
}
