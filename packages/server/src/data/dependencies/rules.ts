import { rulePrincipalSchema } from '@sharetable/shared';
import type { DependencyItem, FieldAccess, Id } from '@sharetable/shared';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';
import { tableOf } from './fields.ts';
import { namedInText } from './uses.ts';
import type { Asking, FieldId, Part, Use } from './uses.ts';

// no text
const NAME = `CASE r.principal_type WHEN 'user' THEN (SELECT name FROM users WHERE id = r.principal_id AND status <> 'removed')
  WHEN 'group' THEN (SELECT name FROM groups WHERE id = r.principal_id) WHEN 'role' THEN (SELECT name FROM custom_roles WHERE id = r.principal_id) END AS who_name`;
const FIELD_RULES = `SELECT r.id, r.principal_type, r.principal_id, r.field_id, r.access, f.table_id, ${NAME}
  FROM field_rules r JOIN fields f ON f.id = r.field_id JOIN tables t ON t.id = f.table_id WHERE t.base_id = ? AND f.deleted_at IS NULL AND t.deleted_at IS NULL ORDER BY t.position, t.id, r.id`;
const RECORD_RULES = `SELECT r.id, r.principal_type, r.principal_id, r.records, r.table_id, ${NAME}
  FROM record_rules r JOIN tables t ON t.id = r.table_id WHERE t.base_id = ? AND t.deleted_at IS NULL ORDER BY t.position, t.id, r.id`;

/** Told to people who get the list of rules for this table. */
export const ruleUses: Part = (asking, wanted) => {
  const { db, schema } = asking;
  const useOf = (row: Row, fieldId: FieldId, access: FieldAccess | null): Use => ({ fieldId, way: 'usedBy', kind: 'rule', item: itemOf(asking, row, access) });
  return [
    ...prepared(db, FIELD_RULES).all(schema.id).flatMap((row) => (wanted.has(row['field_id'] as FieldId) ? [useOf(row, row['field_id'] as FieldId, row['access'] as FieldAccess)] : [])),
    ...prepared(db, RECORD_RULES).all(schema.id).flatMap((row) => [...namedInText(String(row['records']), wanted)].map((id) => useOf(row, id, null))),
  ];
};
function itemOf({ schema, gate, may }: Asking, row: Row, access: FieldAccess | null): DependencyItem | null {
  const tableId = row['table_id'] as Id<'table'>;
  if (!may('access.manage', { level: 'base', id: schema.id }) || !gate.table(tableId).permissions.has('access.manage')) return null;
  const who = rulePrincipalSchema.parse(row['principal_type'] === 'everyone' ? { type: 'everyone' } : { type: row['principal_type'], id: row['principal_id'] });
  const name = who.type === 'user' && !gate.mayName(who.id, schema.id) ? null : row['who_name'];
  return { kind: 'rule', id: row['id'] as Id<'rule'>, table: tableOf(schema, tableId), who, whoName: typeof name === 'string' ? name : null, access };
}
