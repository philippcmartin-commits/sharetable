import { describe, expect, it } from 'vitest';
import {
  ROUTES, BUILT_IN_ROLES, BUILT_IN_ROLE_PERMISSIONS, BUILT_IN_ROLE_RANK, SEPARATE_PERMISSIONS, customRoleSchema, newId, pathParams, recordRuleSchema, routeList, separateGrantSchema,
} from '@toastable/shared';

describe('built-in roles', () => {
  it('contain everything the lower role has', () => {
    for (let i = 1; i < BUILT_IN_ROLES.length; i += 1) {
      const lower = BUILT_IN_ROLES[i - 1]!;
      const higher = BUILT_IN_ROLES[i]!;
      expect(BUILT_IN_ROLE_RANK[higher]).toBeGreaterThan(BUILT_IN_ROLE_RANK[lower]);
      for (const permission of BUILT_IN_ROLE_PERMISSIONS[lower]) expect(BUILT_IN_ROLE_PERMISSIONS[higher].has(permission)).toBe(true);
    }
  });
  it('give the separate permissions to Owners only', () => {
    for (const role of BUILT_IN_ROLES) {
      for (const permission of SEPARATE_PERMISSIONS) expect(BUILT_IN_ROLE_PERMISSIONS[role].has(permission)).toBe(role === 'owner');
    }
  });
});

describe('rules', () => {
  const tableId = newId('table');
  const condition = { fieldId: newId('field'), operator: 'is', value: { actor: 'currentUser' } };
  const rule = (records: unknown) => recordRuleSchema.safeParse({ principal: { type: 'everyone' }, tableId, records }).success;
  it('can name everyone, and refuse filters that would show everything', () => {
    expect(rule('none')).toBe(true);
    expect(rule({ match: 'any', items: [condition] })).toBe(true);
    expect(rule({ match: 'all', items: [] })).toBe(false);
    expect(rule({ match: 'any', items: [condition, { match: 'all', items: [] }] })).toBe(false);
  });
  it('keep users.manage out of roles and scoped grants', () => {
    const principal = { type: 'user', id: newId('user') };
    const scope = { level: 'base', id: newId('base') };
    expect(BUILT_IN_ROLE_PERMISSIONS.owner.has('users.manage' as never)).toBe(false);
    expect(customRoleSchema.safeParse({ name: 'X', rank: 1, permissions: ['users.manage'] }).success).toBe(false);
    expect(separateGrantSchema.safeParse({ principal, scope, permission: 'users.manage' }).success).toBe(false);
    expect(separateGrantSchema.safeParse({ principal, scope, permission: 'export' }).success).toBe(true);
  });
});

describe('routes', () => {
  it('have a unique method and path', () => {
    const keys = routeList.map((route) => `${route.method} ${route.path.replace(/:\w+/g, ':x')}`);
    expect(keys.filter((key, i) => keys.indexOf(key) !== i)).toEqual([]);
  });
  it.each(routeList.map((route) => [route.name, route] as const))('%s is guarded correctly', (_name, route) => {
    if (route.guard.kind === 'permission' && route.guard.scope !== 'installation') expect(pathParams(route.path)).toContain(route.guard.scope);
    if (route.guard.kind === 'permission') expect(route.guard.permissions.length).toBeGreaterThan(0);
    if (route.guard.kind === 'signedIn') expect(route.guard.why.length).toBeGreaterThan(5);
    if (route.tokens === 'read') expect(['GET', 'POST']).toContain(route.method);
    if (route.tokens) expect(route.confirm).toBeUndefined();
    if (route.path.includes('/users') || route.path.includes('/access') || route.path.includes('/groups')) expect(route.tokens).toBeUndefined();
    if (route.guard.kind === 'public') expect(['/api/v1/setup', '/api/v1/session', '/api/v1/invites/look', '/api/v1/invites/accept', '/api/v1/password/reset', '/api/v1/password/forgotten', '/api/v1/forms/open', '/api/v1/forms/send', '/api/v1/forms/choices', '/api/v1/forms/files/:fieldId',
      '/api/v1/sso', '/api/v1/sso/sign-in', '/api/v1/invites/accept-with-provider', '/api/v1/sso/return', '/api/v1/sso/finish',
      '/api/v1/view/open', '/api/v1/view/page', '/api/v1/view/records', '/api/v1/view/record', '/api/v1/view/item', '/api/v1/view/code', '/api/v1/view/change', '/api/v1/view/create', '/api/v1/view/delete', '/api/v1/view/choices',
      '/api/v1/view/files/:viewLinkId/:recordId/:fieldId/:attachmentId',
      '/api/v1/view/pictures/:viewLinkId/:pictureId', '/api/v1/forms/pictures/:formLinkId/:pictureId']).toContain(route.path);
  });
  it('have a way back for everything that can be granted', () => {
    const paths = (method: string) => new Set(routeList.filter((route) => route.method === method).map((route) => route.path as string));
    for (const path of paths('PUT')) if (/(access|permissions)$/.test(path)) expect(paths('DELETE').has(`${path}/:grantId`), path).toBe(true);
  });
  it('check for more than one\'s own rights wherever rights or accounts change', () => {
    const names = ['inviteUser', 'createResetLink', 'removeSecondFactor', 'grantInBase', 'revokeInBase', 'grantInWorkspace', 'revokeInWorkspace', 'grantSeparateInBase', 'updateRole', 'removeRole', 'grantInstallation'] as const;
    for (const name of names) expect((ROUTES[name].guard as { also?: string }).also, name).toMatch(/does not have/);
    for (const name of ['updateUser', 'updateGroup', 'endSession'] as const) expect(ROUTES[name].guard.also, name).toMatch(/lift a restriction/);
    expect(ROUTES.updateSettings.guard.permissions).toEqual(['settings.manage']);
    expect(ROUTES.upsertRecords.guard).toMatchObject({ permissions: ['record.update', 'record.create'] });
  });
});
