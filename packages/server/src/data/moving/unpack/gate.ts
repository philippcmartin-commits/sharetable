import { READ_ONLY_TYPES, SCOPED_PERMISSIONS } from '@sharetable/shared';
import type { FieldAccess, Id, TableAccess } from '@sharetable/shared';
import type { Gate } from '../../gate.ts';
import type { RecordStore } from '../../records/store.ts';

/**
 * For the views, pages and automations of a base that is still arriving. Nobody has a role on it yet, not even whoever brings it here, so the
 * access service gives nothing. Everything inside this one base is open, and nothing outside of it.
 */
export function arrivalGate(store: RecordStore, baseId: Id<'base'>, userId: Id<'user'> | null): Gate {
  const tables = new Map<Id<'table'>, TableAccess>();
  const gate: Gate = {
    actor: { kind: 'system', reason: 'import' }, door: { via: 'base' }, through: () => gate, userId, usersInMyGroups: new Set(), readOnly: false, cause: { userId, via: 'import' },
    table(tableId) {
      let access = tables.get(tableId);
      if (!access) tables.set(tableId, access = accessTo(store, baseId, tableId));
      return access;
    },
    mayName: () => true, knowsPeople: () => true, asLinks: () => ({ recordFilters: null, nameReadable: true }),
  };
  return gate;
}
function accessTo(store: RecordStore, baseId: Id<'base'>, tableId: Id<'table'>): TableAccess {
  const table = store.memory.schema(baseId)?.tables.get(tableId);
  const fields = new Map<Id<'field'>, FieldAccess>((table?.fields ?? []).map((field) => [field.id, READ_ONLY_TYPES.has(field.type) ? 'readOnly' : 'editable']));
  return { tableId, permissions: new Set(table ? SCOPED_PERMISSIONS : []), fields, recordFilters: table ? null : [], doorFilter: null };
}
