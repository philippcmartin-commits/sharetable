import type { Id } from '@sharetable/shared';
import type { Database } from '../../../db/open.ts';
import type { FieldRule, RecordRule, RoleGrant } from '../../access/rows.ts';
import { createAccessStore } from '../../access/store.ts';

/**
 * Rules and roles inside of a base when the snapshot was taken. What counts for a restore are those of today. These are only for a table, field or
 * interface that was deleted for good since, together with everything that protected it.
 */
export interface SealedRights {
  tables: Id<'table'>[]; fields: Id<'field'>[]; interfaces: Id<'interface'>[];
  fieldRules: FieldRule[]; recordRules: RecordRule[]; /** On tables and interfaces. */ grants: RoleGrant[];
}

export function rightsInside(db: Database, baseId: Id<'base'>, tables: readonly Id<'table'>[]): SealedRights {
  const store = createAccessStore(db);
  const interfaces = store.interfacesOf(baseId);
  return {
    tables: [...tables], fields: tables.flatMap((id) => store.fieldsOf(id).map((field) => field.id)), interfaces,
    fieldRules: tables.flatMap((id) => store.fieldRulesOf(id)), recordRules: tables.flatMap((id) => store.recordRulesOf(id)),
    grants: [...tables.map((id) => ({ level: 'table', id }) as const), ...interfaces.map((id) => ({ level: 'interface', id }) as const)].flatMap((scope) => store.roleGrantsAt(scope)),
  };
}
