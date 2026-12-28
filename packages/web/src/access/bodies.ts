import { SEPARATE_PERMISSIONS } from '@sharetable/shared';
import type { FieldAccess, FilterGroup, Id, SeparatePermission, Scope } from '@sharetable/shared';
import { grantPrincipalFromOption, principalFromOption, scopeOfOption } from './principals.ts';
import type { GrantPrincipal, RulePrincipal, RoleRef } from './principals.ts';

interface FieldRuleForm { principal: string; fieldId: string; access: FieldAccess }
export interface FieldRuleBody { principal: RulePrincipal; fieldId: Id<'field'>; access: FieldAccess }

/** The body of `setFieldRule`, or null while the form is incomplete. */
export function fieldRuleBody(form: FieldRuleForm): FieldRuleBody | null {
  const principal = principalFromOption(form.principal);
  if (!principal || form.fieldId === '') return null;
  return { principal, fieldId: form.fieldId as Id<'field'>, access: form.access };
}

export type RecordChoice = 'all' | 'none' | 'filter';
interface RecordRuleForm { principal: string; tableId: string; records: RecordChoice; filter: FilterGroup | null }
export interface RecordRuleBody { principal: RulePrincipal; tableId: Id<'table'>; records: 'all' | 'none' | FilterGroup }

/** The body of `setRecordRule`, or null while the table, principal or filter is missing. */
export function recordRuleBody(form: RecordRuleForm): RecordRuleBody | null {
  const principal = principalFromOption(form.principal);
  if (!principal || form.tableId === '') return null;
  const tableId = form.tableId as Id<'table'>;
  const choice: string = form.records;
  if (choice !== 'all' && choice !== 'none' && choice !== 'filter') return null;
  if (choice !== 'filter') return { principal, tableId, records: choice };
  if (!form.filter || form.filter.items.length === 0) return null;
  return { principal, tableId, records: form.filter };
}

interface GrantForm { principal: string; scope: string }
interface GrantTarget { principal: GrantPrincipal; scope: Scope }

export function grantTarget(form: GrantForm, baseId: Id<'base'> | null): GrantTarget | null {
  const principal = grantPrincipalFromOption(form.principal);
  const scope = scopeOfOption(form.scope, baseId);
  return principal && scope ? { principal, scope } : null;
}

interface RoleGrantForm extends GrantForm { role: string }
interface RoleGrantBody extends GrantTarget { role: RoleRef }

/** The body of `grantInBase` or `grantInWorkspace`, or null while someone, a place or a role is missing. */
export function roleGrantBody(form: RoleGrantForm, baseId: Id<'base'> | null): RoleGrantBody | null {
  const target = grantTarget(form, baseId);
  return target && form.role !== '' ? { ...target, role: form.role as RoleRef } : null;
}

interface SeparateGrantForm extends GrantForm { permission: string }
interface SeparateGrantBody extends GrantTarget { permission: SeparatePermission }

/** An extension belongs to a workspace, so on a base this right does nothing. */
export const ONLY_IN_WORKSPACE = 'extension.edit';
/** The body of `grantSeparateInBase` or `grantSeparateInWorkspace`, or null while someone, a place or a right is missing. */
export function separateGrantBody(form: SeparateGrantForm, { id: baseId, workspaceId }: { id: Id<'base'> | null; workspaceId: Id<'workspace'> }): SeparateGrantBody | null {
  const target = grantTarget(form, baseId);
  if (!target || form.permission === '') return null;
  if (form.permission === ONLY_IN_WORKSPACE) return { principal: target.principal, scope: { level: 'workspace', id: workspaceId }, permission: ONLY_IN_WORKSPACE };
  if (!(SEPARATE_PERMISSIONS as readonly string[]).includes(form.permission)) return null;
  return { ...target, permission: form.permission as SeparatePermission };
}

type CheckTarget = Scope | { fieldId: Id<'field'> } | { recordId: Id<'record'> };

/** What `explainAccess` is asked about. A field or record sits in a table of the base. */
export function checkTarget(baseId: Id<'base'>, tableId: string, fieldId: string, recordId: string): CheckTarget {
  if (fieldId !== '') return { fieldId: fieldId as Id<'field'> };
  if (recordId !== '') return { recordId: recordId as Id<'record'> };
  if (tableId !== '') return { level: 'table', id: tableId as Id<'table'> };
  return { level: 'base', id: baseId };
}
