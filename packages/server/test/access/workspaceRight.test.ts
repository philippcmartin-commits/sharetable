import { describe, expect, it } from 'vitest';
import type { ApiErrorCode, Id, Scope } from '@sharetable/shared';
import { createWorld, everyone, principal, signedIn, smallOffice, viewAs, VIEWER } from './world.ts';

const refused = (work: () => unknown): ApiErrorCode | 'worked' => {
  try { work(); return 'worked'; } catch (error) {
    if (error instanceof Error && 'code' in error) return error.code as ApiErrorCode;
    throw error;
  }
};
/** Eve owns the base and has shut the Owner of the workspace out of it. A hidden field and a record rule are there too. */
function shutOut() {
  const world = createWorld();
  const office = smallOffice(world);
  const [owner, eve, ben] = [world.user(), world.user(), world.user()];
  world.grant(owner, office.ws, 'owner');
  world.grant(eve, office.app, 'owner');
  world.fieldRule(everyone, office.salary, 'hidden');
  world.recordRule(everyone, office.staff, 'none');
  const { id: closed } = world.changes.grantRole(signedIn(eve), office.app, { principal: principal(owner), scope: office.app, role: 'none' });
  const reads = (scope: Scope = office.staff, who: Id<'user'> = owner) => world.can(who, 'record.read', scope);
  return { world, ...office, owner, eve, ben, closed, reads, changes: world.changes };
}

describe('access.manage on the workspace', () => {
  it.each(['workspace', 'base'] as const)('undoes "No access" in a base through the %s path', (level) => {
    const { world, ws, app, owner, closed, reads, changes } = shutOut();
    expect(reads()).toBe(false);
    changes.revokeRole(signedIn(owner), level === 'workspace' ? ws : app, closed);
    expect(reads()).toBe(true);
    expect(world.can(owner, 'access.manage', app)).toBe(true);
  });
  it.each(['workspace', 'base'] as const)('gives and takes roles and permissions on everything inside through the %s path', (level) => {
    const { world, ws, app, staff, portal, owner, eve, ben, changes, reads } = shutOut();
    world.grant(owner, staff, 'viewer');
    const path = level === 'workspace' ? ws : app;
    for (const scope of [app, staff, portal]) {
      const role = changes.grantRole(signedIn(owner), path, { principal: principal(ben), scope, role: 'editor' });
      const permission = changes.grantSeparate(signedIn(owner), path, { principal: principal(ben), scope, permission: 'export' });
      expect(world.can(ben, 'export', scope)).toBe(true);
      changes.revokeSeparate(signedIn(owner), path, permission.id);
      changes.revokeRole(signedIn(owner), path, role.id);
      expect(reads(scope, ben)).toBe(false);
    }
    const eves = world.store.roleGrantsAt(app).find((grant) => grant.principal.id === eve)!;
    expect(refused(() => changes.revokeRole(signedIn(owner), path, eves.id))).toBe('worked');
  });
  it('lists what was given there, but no rules, and opens no records', () => {
    const { world, ws, app, staff, owner, eve, closed, changes, reads } = shutOut();
    const eves = world.store.roleGrantsAt(app).find((grant) => grant.principal.id === eve)!.id;
    const list = changes.listAccess(signedIn(owner), app);
    expect(list.roles.map((grant) => grant.id).sort()).toEqual([closed, eves].sort());
    expect([list.fieldRules, list.recordRules]).toEqual([[], []]);
    expect(changes.listAccess(signedIn(owner), ws).roles.map((grant) => grant.id)).toEqual(expect.arrayContaining([closed, eves]));
    expect(reads()).toBe(false);
    expect(world.service.table(signedIn(owner), { via: 'base' }, staff.id).fields.size).toBe(0);
    expect(refused(() => changes.setRecordRule(signedIn(owner), app.id, { principal: everyone, tableId: staff.id, records: 'all' }))).toBe('notFound');
  });
  it('gives no more than the person has on the workspace', () => {
    const { world, ws, app, ben, eve, changes } = shutOut();
    const admin = world.user();
    world.grant(admin, ws, world.role(90, [...VIEWER, 'access.manage']));
    world.grant(admin, app, 'none');
    const give = (role: 'viewer' | 'editor', to = ben) => refused(() => changes.grantRole(signedIn(admin), app, { principal: principal(to), scope: app, role }));
    expect([give('editor'), give('viewer'), give('viewer', eve)]).toEqual(['notAllowed', 'worked', 'notAllowed']);
  });
  it('ends at the workspace, and with "No access" on the workspace itself', () => {
    const { world, ws, app, owner, ben, changes } = shutOut();
    const foreign = world.table(world.base(world.workspace()));
    expect(refused(() => changes.grantRole(signedIn(owner), ws, { principal: principal(ben), scope: foreign, role: 'viewer' }))).toBe('notFound');
    const other = world.user();
    world.grant(world.group(other), ws, 'owner');
    world.grant(other, ws, 'none');
    expect(refused(() => changes.listAccess(signedIn(other), app))).toBe('notFound');
    world.trash('base', app.id);
    expect(refused(() => changes.grantRole(signedIn(owner), ws, { principal: principal(ben), scope: app, role: 'viewer' }))).toBe('notFound');
  });
  it('is what canGrant answers, for signed-in people only', () => {
    const { world, ws, app, staff, portal, owner, eve, ben } = shutOut();
    const { canGrant } = world.service;
    expect([ws, app, staff, portal].map((scope) => canGrant(signedIn(owner), scope))).toEqual([true, true, true, true]);
    expect([ws, app, staff].map((scope) => canGrant(signedIn(eve), scope))).toEqual([false, true, true]);
    expect([canGrant(signedIn(ben), app), canGrant(world.token(owner, [app.id], true), app), canGrant(viewAs(eve, owner, app.id), app)]).toEqual([false, false, false]);
    world.setStatus(owner, 'suspended');
    expect(canGrant(signedIn(owner), app)).toBe(false);
  });
});

describe('a table that the Owner of the base does not manage', () => {
  it('is out of reach for giving and taking, in all four operations', () => {
    const { world, app, staff, eve, ben, changes } = shutOut();
    world.grant(eve, staff, 'viewer');
    world.permit(eve, staff, 'export');
    const [role, permission] = [world.grant(ben, staff, 'none'), world.permit(ben, staff, 'export')];
    const input = { principal: principal(ben), scope: staff } as const;
    const four = [
      () => changes.grantRole(signedIn(eve), app, { ...input, role: 'viewer' }), () => changes.revokeRole(signedIn(eve), app, role),
      () => changes.grantSeparate(signedIn(eve), app, { ...input, permission: 'export' }), () => changes.revokeSeparate(signedIn(eve), app, permission),
    ];
    expect(four.map(refused)).toEqual(Array(4).fill('notAllowed'));
    world.run("UPDATE role_grants SET role = 'none' WHERE principal_id = ? AND scope_id = ?", eve, staff.id);
    expect(four.map(refused)).toEqual(Array(4).fill('notFound'));
  });
});

describe('the page of a workspace', () => {
  it('names the bases one can open, and says that there are others', () => {
    const { world, ws, app, staff, portal, owner, ben, closed, changes } = shutOut();
    const [open, foreign] = [world.base(ws), world.base(world.workspace())];
    const [table, other] = [world.table(open), world.table(foreign)];
    world.recordRule(everyone, table, 'none');
    world.fieldRule(everyone, world.field(table), 'hidden');
    world.recordRule(everyone, other, 'none');
    for (const scope of [staff, portal, table]) world.grant(ben, scope, 'viewer');
    const list = changes.listWorkspace(signedIn(owner), ws);
    expect(list.bases.toSorted((a, b) => Number(a.name === null) - Number(b.name === null))).toEqual([{ id: open.id, name: open.id, rules: 2 }, { id: app.id, name: null, rules: null }]);
    expect(Object.fromEntries(list.parts.map(({ id, baseId, name }) => [id, [baseId, name]]))).toEqual({ [staff.id]: [app.id, null], [portal.id]: [app.id, null], [table.id]: [open.id, table.id] });
    // Rules are told by the base, and nothing of another workspace is.
    expect([list.fieldRules, list.recordRules]).toEqual([[], []]);
    expect(JSON.stringify(list)).not.toContain(foreign.id);
    changes.revokeRole(signedIn(owner), ws, closed);
    expect(changes.listWorkspace(signedIn(owner), ws).bases.find(({ id }) => id === app.id)).toEqual({ id: app.id, name: app.id, rules: 2 });
    world.trash('base', app.id);
    expect(changes.listWorkspace(signedIn(owner), ws).bases.map(({ id }) => id)).toEqual([open.id]);
  });
  it('is only for whoever manages access on the workspace', () => {
    const { world, ws, eve, ben, changes } = shutOut();
    const editor = world.user();
    world.grant(editor, ws, 'editor');
    for (const [who, answer] of [[eve, 'notAllowed'], [ben, 'notFound'], [editor, 'notAllowed']] as const) {
      expect(refused(() => changes.listWorkspace(signedIn(who), ws))).toBe(answer);
      expect(refused(() => changes.explainIn(signedIn(who), ws, ben, ws))).toBe(answer);
    }
  });
  it('explains a base from which its reader is shut out, and nothing outside', () => {
    const { world, ws, app, staff, owner, eve, closed, changes } = shutOut();
    const [foreign, invented] = [world.base(world.workspace()), world.user()];
    expect(changes.explainIn(signedIn(owner), ws, owner, app).permissions['record.read']).toMatchObject({ allowed: false, reasons: [{ grantId: closed }] });
    expect(changes.explainIn(signedIn(owner), ws, eve, staff).permissions['access.manage'].allowed).toBe(true);
    expect(refused(() => changes.explainIn(signedIn(owner), ws, eve, foreign))).toBe('notFound');
    world.run('DELETE FROM users WHERE id = ?', invented);
    expect(refused(() => changes.explainIn(signedIn(owner), ws, invented, app))).toBe('notFound');
  });
});
