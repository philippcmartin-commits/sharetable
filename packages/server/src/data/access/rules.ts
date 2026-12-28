import type { FieldAccess, Id } from '@sharetable/shared';
import type { Row, Statements } from './statements.ts';
import type { FieldRule, RecordRule, RulePrincipal } from './rows.ts';

const principal = (row: Row): RulePrincipal =>
  (row['principal_type'] === 'everyone' ? { type: 'everyone' } : { type: row['principal_type'], id: row['principal_id'] }) as RulePrincipal;
const fieldRule = (row: Row): FieldRule => ({ id: row['id'] as Id<'rule'>, principal: principal(row), fieldId: row['field_id'] as Id<'field'>, access: row['access'] as FieldAccess });
const recordRule = (row: Row): RecordRule => ({ id: row['id'] as Id<'rule'>, principal: principal(row), tableId: row['table_id'] as Id<'table'>, records: JSON.parse(row['records'] as string) as unknown });
const named = (who: RulePrincipal): [string, string] => [who.type, who.type === 'everyone' ? '' : who.id];

const FIELD = 'SELECT r.id, r.principal_type, r.principal_id, r.field_id, r.access FROM field_rules r';
const RECORD = 'SELECT id, principal_type, principal_id, table_id, records FROM record_rules';

export function ruleQueries(sql: Statements) {
  return {
    /** Also rules about fields in the trash. */
    fieldRulesOf: (tableId: Id<'table'>): FieldRule[] => sql.all(`${FIELD} JOIN fields f ON f.id = r.field_id WHERE f.table_id = ? ORDER BY r.id`, tableId).map(fieldRule),
    recordRulesOf: (tableId: Id<'table'>): RecordRule[] => sql.all(`${RECORD} WHERE table_id = ? ORDER BY id`, tableId).map(recordRule),
    fieldRule(id: string): FieldRule | null { const row = sql.one(`${FIELD} WHERE r.id = ?`, id); return row ? fieldRule(row) : null; },
    recordRule(id: string): RecordRule | null { const row = sql.one(`${RECORD} WHERE id = ?`, id); return row ? recordRule(row) : null; },
    tablesWithRules: (): Id<'table'>[] => sql.all(
      'SELECT table_id AS id FROM record_rules UNION SELECT f.table_id FROM field_rules r JOIN fields f ON f.id = r.field_id ORDER BY 1',
    ).map((row) => row['id'] as Id<'table'>),
    roleInRules: (role: string): boolean => sql.one(
      `SELECT 1 AS found FROM field_rules WHERE principal_type = 'role' AND principal_id = ?
       UNION ALL SELECT 1 FROM record_rules WHERE principal_type = 'role' AND principal_id = ?`, role, role,
    ) !== undefined,
  };
}

export function ruleChanges(sql: Statements) {
  return {
    /** One rule per person, group, role or everyone and field. A second one replaces the first, keeps its ID and returns it. */
    saveFieldRule(rule: FieldRule): Id<'rule'> {
      const [type, id] = named(rule.principal);
      sql.run(`INSERT INTO field_rules (id, principal_type, principal_id, field_id, access) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (principal_type, principal_id, field_id) DO UPDATE SET access = excluded.access`, rule.id, type, id, rule.fieldId, rule.access);
      return sql.one('SELECT id FROM field_rules WHERE principal_type = ? AND principal_id = ? AND field_id = ?', type, id, rule.fieldId)?.['id'] as Id<'rule'>;
    },
    saveRecordRule(rule: RecordRule): Id<'rule'> {
      const [type, id] = named(rule.principal);
      sql.run(`INSERT INTO record_rules (id, principal_type, principal_id, table_id, records) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (principal_type, principal_id, table_id) DO UPDATE SET records = excluded.records`, rule.id, type, id, rule.tableId, JSON.stringify(rule.records));
      return sql.one('SELECT id FROM record_rules WHERE principal_type = ? AND principal_id = ? AND table_id = ?', type, id, rule.tableId)?.['id'] as Id<'rule'>;
    },
    removeRule(id: Id<'rule'>): void {
      sql.run('DELETE FROM field_rules WHERE id = ?', id);
      sql.run('DELETE FROM record_rules WHERE id = ?', id);
    },
  };
}
