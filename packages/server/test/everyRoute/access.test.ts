import type { AccessRouteName } from '@sharetable/shared';
import type { Things } from './cast.ts';
import { everyRoute, inBase, inWorkspace, installation, own } from './matrix.ts';
import type { Case } from './matrix.ts';

const users = installation('users');
const someone = (t: Things) => ({ type: 'user', id: t.people.neutral });
const base = (t: Things) => ({ level: 'base', id: t.base });
const workspace = (t: Things) => ({ level: 'workspace', id: t.workspace });
/** Not even `record.read`: a user manager without a role can't hand that out. */
const emptyRole = { name: 'Empty', rank: 5, permissions: [] };

const cases: Record<AccessRouteName, Case> = {
  listRoles: { expected: own({ reads: true }), request: () => ['/roles'] },
  createRole: { expected: users, request: () => ['/roles', emptyRole] },
  updateRole: { expected: users, request: (t) => [`/roles/${t.role}`, { name: 'Renamed', rank: 15, permissions: ['record.read'] }] },
  removeRole: { expected: users, request: (t) => [`/roles/${t.role}`] },

  listWorkspaceAccess: { expected: inWorkspace({ reads: true }), request: (t) => [`/workspaces/${t.workspace}/access`] },
  grantInWorkspace: { alone: true, expected: inWorkspace(), request: (t) => [`/workspaces/${t.workspace}/access`, { principal: someone(t), scope: workspace(t), role: 'viewer' }] },
  explainInWorkspace: { expected: inWorkspace(), request: (t) => [`/workspaces/${t.workspace}/access/explain`, { userId: t.people.viewer, target: base(t) }] },
  revokeInWorkspace: { expected: inWorkspace(), request: (t) => [`/workspaces/${t.workspace}/access/${t.grants.workspace}`] },
  grantSeparateInWorkspace: { alone: true, expected: inWorkspace(), request: (t) => [`/workspaces/${t.workspace}/permissions`, { principal: someone(t), scope: workspace(t), permission: 'export' }] },
  revokeSeparateInWorkspace: { expected: inWorkspace(), request: (t) => [`/workspaces/${t.workspace}/permissions/${t.separate.workspace}`] },
  peopleInWorkspace: { expected: inWorkspace({ reads: true }), request: (t) => [`/workspaces/${t.workspace}/people`] },

  listBaseAccess: { expected: inBase('owner', { reads: true }), request: (t) => [`/bases/${t.base}/access`] },
  grantInBase: { alone: true, expected: inBase('owner'), request: (t) => [`/bases/${t.base}/access`, { principal: someone(t), scope: base(t), role: 'viewer' }] },
  revokeInBase: { expected: inBase('owner'), request: (t) => [`/bases/${t.base}/access/${t.grants.base}`] },
  grantSeparateInBase: { alone: true, expected: inBase('owner'), request: (t) => [`/bases/${t.base}/permissions`, { principal: someone(t), scope: base(t), permission: 'export' }] },
  revokeSeparateInBase: { expected: inBase('owner'), request: (t) => [`/bases/${t.base}/permissions/${t.separate.base}`] },
  setFieldRule: { alone: true, expected: inBase('owner'), request: (t) => [`/bases/${t.base}/field-rules`, { principal: { type: 'everyone' }, fieldId: t.nameField, access: 'hidden' }] },
  setRecordRule: { expected: inBase('owner'), request: (t) => [`/bases/${t.base}/record-rules`, { principal: { type: 'everyone' }, tableId: t.table, records: 'none' }] },
  removeRule: { expected: inBase('owner'), request: (t) => [`/bases/${t.base}/rules/${t.rule}`] },
  peopleInBase: { expected: inBase('viewer', { tokens: 'read', reads: true, but: { tableOnly: 'yes', tableToken: 'yes', besideToken: 'yes' } }), request: (t) => [`/bases/${t.base}/people`] },
  startViewAs: { alone: true, expected: inBase('owner'), request: (t) => [`/bases/${t.base}/view-as`, { userId: t.people.viewer }] },
  stopViewAs: { alone: true, expected: { ...own(), viewingAs: 'yes' }, request: () => ['/session/view-as'] },
  explainAccess: { expected: inBase('owner'), request: (t) => [`/bases/${t.base}/access/explain`, { userId: t.people.viewer, target: base(t) }] },

  listInstallationGrants: { expected: users, request: () => ['/installation-permissions'] },
  grantInstallation: { expected: users, request: (t) => ['/installation-permissions', { principal: someone(t), permission: 'users.manage' }] },
  revokeInstallation: { expected: users, request: (t) => [`/installation-permissions/${t.separate.installation}`] },
};
everyRoute(cases);
