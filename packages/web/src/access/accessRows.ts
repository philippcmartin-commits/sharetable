import { locale, t } from '@sharetable/shared';
import type { AccessAnswer, BaseDescription, FieldAccess, PeopleAnswer, RoleGrantEntry, RoleSummary, Scope } from '@sharetable/shared';
import { PERMISSION_TEXTS } from '../admin/permissionTexts.ts';
import { principalName, roleName, scopeLabel } from './principals.ts';

type BaseLike = Pick<BaseDescription, 'name' | 'tables'>;
type FieldRuleEntry = AccessAnswer['fieldRules'][number];
type RecordRuleEntry = AccessAnswer['recordRules'][number];
type SeparateEntry = AccessAnswer['permissions'][number];

export const FIELD_ACCESSES: readonly FieldAccess[] = ['hidden', 'readOnly', 'editable'];
export const FIELD_ACCESS_TEXTS: Record<FieldAccess, string> = { hidden: t('Hidden'), readOnly: t('Read only'), editable: t('Editable') };

const SCOPE_RANK: Record<Scope['level'], number> = { workspace: 0, base: 1, table: 2, interface: 3 };

export interface PeopleRow {
  key: string;
  grant: RoleGrantEntry;
  who: string;
  where: string;
  roleText: string;
  fromWorkspace: boolean;
}

export function peopleRows(
  workspaceRoles: readonly RoleGrantEntry[], access: AccessAnswer, roles: readonly RoleSummary[],
  people: PeopleAnswer, base: BaseLike,
): PeopleRow[] {
  const rowOf = (grant: RoleGrantEntry, fromWorkspace: boolean): PeopleRow => ({
    key: grant.id, grant, who: principalName(grant.principal, people, roles), where: scopeLabel(grant.scope, base),
    roleText: roleName(roles, grant.role), fromWorkspace,
  });
  const rows = [
    ...workspaceRoles.filter((grant) => grant.scope.level === 'workspace').map((grant) => rowOf(grant, true)),
    ...access.roles.filter((grant) => grant.scope.level === 'base' || grant.scope.level === 'table').map((grant) => rowOf(grant, false)),
  ];
  return rows.sort((a, b) => a.who.localeCompare(b.who, locale())
    || SCOPE_RANK[a.grant.scope.level] - SCOPE_RANK[b.grant.scope.level]
    || a.where.localeCompare(b.where, locale())
    || a.roleText.localeCompare(b.roleText, locale())
    || a.key.localeCompare(b.key));
}

export interface SeparateRow {
  key: string;
  grant: SeparateEntry;
  who: string;
  permissionLabel: string;
  where: string;
  fromWorkspace: boolean;
}

/** `permissions`: those given on the workspace count here too, but can't be changed here. */
export function separateRows(permissions: readonly SeparateEntry[], roles: readonly RoleSummary[], people: PeopleAnswer, base: BaseLike): SeparateRow[] {
  return permissions
    .filter((grant) => grant.scope.level !== 'interface')
    .map((grant) => ({
      key: grant.id, grant, who: principalName(grant.principal, people, roles),
      permissionLabel: PERMISSION_TEXTS[grant.permission].label, where: scopeLabel(grant.scope, base),
      fromWorkspace: grant.scope.level === 'workspace',
    }))
    .sort((a, b) => a.who.localeCompare(b.who, locale())
      || SCOPE_RANK[a.grant.scope.level] - SCOPE_RANK[b.grant.scope.level]
      || a.where.localeCompare(b.where, locale())
      || a.permissionLabel.localeCompare(b.permissionLabel, locale())
      || a.key.localeCompare(b.key));
}

export interface FieldRuleRow {
  key: string;
  rule: FieldRuleEntry;
  fieldId: string;
  tableName: string;
  fieldName: string;
  who: string;
  accessLabel: string;
}

export function fieldRuleRows(
  rules: readonly FieldRuleEntry[], roles: readonly RoleSummary[], people: PeopleAnswer, base: BaseLike,
): FieldRuleRow[] {
  const order = new Map(base.tables.map((table, index) => [table.id, index]));
  const find = (fieldId: string) => {
    for (const table of base.tables) {
      const field = table.fields.find((one) => one.id === fieldId);
      if (field) return { table, field };
    }
    return null;
  };
  const ranked = rules.map((rule) => {
    const found = find(rule.fieldId);
    const row: FieldRuleRow = {
      key: rule.id, rule, fieldId: rule.fieldId, tableName: found?.table.name ?? t('Unknown table'),
      fieldName: found?.field.name ?? t('Unknown field'), who: principalName(rule.principal, people, roles),
      accessLabel: FIELD_ACCESS_TEXTS[rule.access],
    };
    return { row, rank: found ? order.get(found.table.id) ?? base.tables.length : base.tables.length };
  });
  return ranked.sort((a, b) => a.rank - b.rank
    || a.row.tableName.localeCompare(b.row.tableName, locale())
    || a.row.fieldName.localeCompare(b.row.fieldName, locale())
    || a.row.who.localeCompare(b.row.who, locale())
    || a.row.key.localeCompare(b.row.key))
    .map(({ row }) => row);
}

export interface RecordRuleRow {
  key: string;
  rule: RecordRuleEntry;
  tableId: string;
  tableName: string;
  who: string;
  recordsLabel: string;
}

export function recordsText(records: RecordRuleEntry['records']): string {
  if (records === 'all') return t('All records');
  if (records === 'none') return t('No records');
  if (records === null) return t('No records (the filter cannot be read)');
  return t('Only records that match a filter');
}

export function recordRuleRows(
  rules: readonly RecordRuleEntry[], roles: readonly RoleSummary[], people: PeopleAnswer, base: BaseLike,
): RecordRuleRow[] {
  const order = new Map(base.tables.map((table, index) => [table.id, index]));
  const ranked = rules.map((rule) => {
    const table = base.tables.find((one) => one.id === rule.tableId);
    const row: RecordRuleRow = {
      key: rule.id, rule, tableId: rule.tableId, tableName: table?.name ?? t('Unknown table'),
      who: principalName(rule.principal, people, roles), recordsLabel: recordsText(rule.records),
    };
    return { row, rank: table ? order.get(table.id) ?? base.tables.length : base.tables.length };
  });
  return ranked.sort((a, b) => a.rank - b.rank
    || a.row.tableName.localeCompare(b.row.tableName, locale())
    || a.row.who.localeCompare(b.row.who, locale())
    || a.row.key.localeCompare(b.row.key))
    .map(({ row }) => row);
}
