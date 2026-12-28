import { z } from 'zod';
import { idSchema } from '../../model/ids.ts';
import { customRoleSchema, fieldRuleSchema, recordRuleSchema, roleGrantSchema, scopeSchema, separateGrantSchema, installationGrantSchema } from '../../access/rules.ts';
import { openInAddress, openTablesSchema } from '../sharing.ts';
import type { Route } from '../routeTypes.ts';

const also = 'the grant lies inside the scope of the path and nobody affected has or gets a right the user does not have';
const inBase = { kind: 'permission', permissions: ['access.manage'], scope: 'baseId', also } as const;
/** Roles and separate permissions. Someone with access.manage on the workspace is never shut out of these. */
const grantsInBase = { ...inBase, grants: true } as const;
const inWorkspace = { kind: 'permission', permissions: ['access.manage'], scope: 'workspaceId', also } as const;
const installation = { kind: 'permission', permissions: ['users.manage'], scope: 'installation', also: 'nobody affected has or gets a right the user does not have' } as const;

export const accessRoutes = {
  listRoles: { method: 'GET', path: '/api/v1/roles', summary: 'Built-in and custom roles', guard: { kind: 'signedIn', why: 'names of roles are not secret' } },
  createRole: { method: 'POST', path: '/api/v1/roles', summary: 'Create a custom role', guard: installation, confirm: true, audit: 'createRole', body: customRoleSchema },
  updateRole: { method: 'PUT', path: '/api/v1/roles/:roleId', summary: 'Change a custom role', guard: installation, confirm: true, audit: 'updateRole', body: customRoleSchema },
  removeRole: { method: 'DELETE', path: '/api/v1/roles/:roleId', summary: 'Remove a custom role that nobody has', guard: installation, confirm: true, audit: 'removeRole' },

  listWorkspaceAccess: { method: 'GET', path: '/api/v1/workspaces/:workspaceId/access', summary: 'Roles and separate permissions given on the workspace and everything in it', guard: inWorkspace },
  grantInWorkspace: { method: 'PUT', path: '/api/v1/workspaces/:workspaceId/access', summary: 'Give a role on the workspace or something in it', guard: inWorkspace, confirm: true, audit: 'grantRole', body: roleGrantSchema },
  explainInWorkspace: {
    method: 'POST', path: '/api/v1/workspaces/:workspaceId/access/explain', summary: 'What a user can do in the workspace or something in it and which grant decided', guard: inWorkspace, audit: 'explainAccess',
    body: z.strictObject({ userId: idSchema('user'), target: scopeSchema }),
  },
  revokeInWorkspace: { method: 'DELETE', path: '/api/v1/workspaces/:workspaceId/access/:grantId', summary: 'Take a role away', guard: inWorkspace, confirm: true, audit: 'revokeRole' },

  listBaseAccess: { method: 'GET', path: '/api/v1/bases/:baseId/access', summary: 'Roles and separate permissions in a base, and rules for those who may change them', guard: grantsInBase },
  grantInBase: { method: 'PUT', path: '/api/v1/bases/:baseId/access', summary: 'Give a role on the base, a table or an interface', guard: grantsInBase, confirm: true, audit: 'grantRole', body: roleGrantSchema },
  revokeInBase: { method: 'DELETE', path: '/api/v1/bases/:baseId/access/:grantId', summary: 'Take a role away', guard: grantsInBase, confirm: true, audit: 'revokeRole' },
  setFieldRule: { method: 'PUT', path: '/api/v1/bases/:baseId/field-rules', summary: 'Hide a field or make it read-only', guard: inBase, confirm: true, audit: 'setFieldRule', body: fieldRuleSchema },
  setRecordRule: { method: 'PUT', path: '/api/v1/bases/:baseId/record-rules', takes: 'large', summary: 'Limit which records are visible', guard: inBase, confirm: true, audit: 'setRecordRule',
    body: recordRuleSchema.extend({ open: openTablesSchema }) },
  removeRule: { method: 'DELETE', path: '/api/v1/bases/:baseId/rules/:ruleId', summary: 'Remove a field or record rule', guard: inBase, confirm: true, audit: 'removeRule', query: openInAddress },
  grantSeparateInWorkspace: {
    method: 'PUT', path: '/api/v1/workspaces/:workspaceId/permissions', summary: 'Grant export, tokens, automations and so on',
    guard: inWorkspace, confirm: true, audit: 'grantPermission', body: separateGrantSchema,
  },
  grantSeparateInBase: { method: 'PUT', path: '/api/v1/bases/:baseId/permissions', summary: 'The same for a base, table or interface', guard: grantsInBase, confirm: true, audit: 'grantPermission', body: separateGrantSchema },
  revokeSeparateInWorkspace: { method: 'DELETE', path: '/api/v1/workspaces/:workspaceId/permissions/:grantId', summary: 'Take a separate permission away', guard: inWorkspace, confirm: true, audit: 'revokePermission' },
  revokeSeparateInBase: { method: 'DELETE', path: '/api/v1/bases/:baseId/permissions/:grantId', summary: 'Take a separate permission away', guard: grantsInBase, confirm: true, audit: 'revokePermission' },
  peopleInWorkspace: { method: 'GET', path: '/api/v1/workspaces/:workspaceId/people', summary: 'IDs and names of all active users and groups, to share with', guard: inWorkspace },
  peopleInBase: {
    method: 'GET', path: '/api/v1/bases/:baseId/people', summary: 'IDs and names for user fields: everyone active for access.manage, otherwise those with a role on the base or a table',
    guard: { kind: 'signedIn', why: 'needs a role on the base or a table; interface access is not enough and is not listed, so clients do not see each other' }, tokens: 'read',
  },
  startViewAs: { method: 'POST', path: '/api/v1/bases/:baseId/view-as', summary: 'See the base as another user, reading only', guard: inBase, confirm: true, audit: 'viewAsUser', body: z.strictObject({ userId: idSchema('user') }) },
  stopViewAs: { method: 'DELETE', path: '/api/v1/session/view-as', summary: 'Stop it', guard: { kind: 'signedIn', why: 'own session' } },
  explainAccess: {
    method: 'POST', path: '/api/v1/bases/:baseId/access/explain', summary: 'What a user can do with an object and which rule decided', guard: inBase, audit: 'explainAccess',
    body: z.strictObject({ userId: idSchema('user'), target: z.union([scopeSchema, z.strictObject({ fieldId: idSchema('field') }), z.strictObject({ recordId: idSchema('record') })]) }),
  },

  listInstallationGrants: { method: 'GET', path: '/api/v1/installation-permissions', summary: 'Who can manage users or settings', guard: installation },
  grantInstallation: {
    method: 'PUT', path: '/api/v1/installation-permissions', summary: 'Let someone manage users or settings; only what the user has too',
    guard: installation, confirm: true, audit: 'grantPermission', body: installationGrantSchema,
  },
  revokeInstallation: { method: 'DELETE', path: '/api/v1/installation-permissions/:grantId', summary: 'Take it away; the last holder of each stays', guard: installation, confirm: true, audit: 'revokePermission' },
} satisfies Record<string, Route>;
