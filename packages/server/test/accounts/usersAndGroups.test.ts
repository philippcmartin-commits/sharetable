import { newId, ROUTES } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { createGroup, listGroups, listUsers, removeGroup, removeUser, signIn, updateGroup, updateUser } from '../../src/accounts/index.ts';
import { PASSWORD, add, addBase, addWorkspace, auditOf, codeOf, grantInstallation, grantRole, isOpen, tryAs, withAdmin } from './world.ts';
import type { World } from './world.ts';

const count = (w: World, sql: string, id: string) => Number(w.db.prepare(sql).get(id)?.['n']);

describe('users', () => {
  it('are listed without anything secret, for user managers only', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    expect(listUsers(w.accounts, w.admin.caller).map((one) => one.name)).toEqual(['Ada Admin', 'Ben']);
    expect(JSON.stringify(listUsers(w.accounts, w.admin.caller))).not.toMatch(/argon2|hash/i);
    expect(await codeOf(() => listUsers(w.accounts, ben.caller))).toBe('notAllowed');
    const token = { actor: { kind: 'token', userId: w.admin.id, tokenId: newId('token'), baseIds: [], canWrite: true } as const, address: null };
    expect(await codeOf(() => listUsers(w.accounts, token))).toBe('notAllowed');
  });
  it('are renamed, suspended and restored', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    updateUser(w.accounts, w.admin.caller, ben.id, { name: ' Benno ', suspended: true });
    expect(listUsers(w.accounts, w.admin.caller)[1]).toMatchObject({ name: 'Benno', status: 'suspended' });
    w.rule.exceeds = (change) => change.kind === 'account' && change.action === 'restore';
    expect(await codeOf(() => updateUser(w.accounts, w.admin.caller, ben.id, { suspended: false }))).toBe('notAllowed');
    w.rule.exceeds = () => false;
    updateUser(w.accounts, w.admin.caller, ben.id, { suspended: false });
    expect(await codeOf(() => signIn(w.accounts, tryAs(ben.email)))).toBe('none');
    expect(await codeOf(() => updateUser(w.accounts, ben.caller, w.admin.id, { name: 'X' }))).toBe('notAllowed');
    expect(auditOf(w, 'updateUser').map((entry) => entry.details['result'])).toEqual(['failed', 'done', 'failed', 'done']);
  });
  it('can be suspended by any user manager, whatever rights they have', async () => {
    const w = await withAdmin();
    const [ben, cleo] = [await add(w, 'Ben'), await add(w, 'Cleo')];
    grantInstallation(w, ben.id, 'users.manage');
    w.rule.exceeds = () => true;
    expect(await codeOf(() => updateUser(w.accounts, ben.caller, cleo.id, { suspended: true }))).toBe('none');
  });
  it('lose grants, rules, memberships, sessions and tokens when removed, and the address is free again', async () => {
    const w = await withAdmin();
    const [ben, base, workspace] = [await add(w, 'Ben'), addBase(w), addWorkspace(w)];
    const group = createGroup(w.accounts, w.admin.caller, 'Team').id;
    updateGroup(w.accounts, w.admin.caller, group, { userIds: [ben.id] });
    grantRole(w, ben.id, workspace, 'editor');
    w.accounts.data.tokens.add({ id: newId('token'), userId: ben.id, name: 'T', baseIds: [base], canWrite: false, canWriteScripts: false, tables: [], createdAt: 't', expiresAt: null, secretHash: 'h' });
    removeUser(w.accounts, w.admin.caller, ben.id);
    for (const [table, column] of [['role_grants', 'principal_id'], ['group_members', 'user_id'], ['sessions', 'user_id'], ['api_tokens', 'user_id'], ['known_devices', 'user_id']]) {
      expect(count(w, `SELECT count(*) AS n FROM ${table} WHERE ${column} = ?`, ben.id)).toBe(0);
    }
    expect(w.accounts.data.users.byId(ben.id)).toMatchObject({ name: 'Ben', status: 'removed', passwordHash: '' });
    expect(await codeOf(() => signIn(w.accounts, tryAs(ben.email)))).toBe('notSignedIn');
    expect(await codeOf(() => removeUser(w.accounts, w.admin.caller, ben.id))).toBe('notFound');
    expect((await add(w, 'Ben')).id).not.toBe(ben.id);
  });
});

describe('the last one', () => {
  it('who can manage users or settings stays', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    const stop = () => codeOf(() => updateUser(w.accounts, w.admin.caller, w.admin.id, { suspended: true }));
    expect(await stop()).toBe('conflict');
    expect(isOpen(w, w.admin)).toBe(true);
    grantInstallation(w, ben.id, 'users.manage');
    expect(await stop()).toBe('conflict');
    grantInstallation(w, ben.id, 'settings.manage');
    updateUser(w.accounts, w.admin.caller, ben.id, { suspended: true });
    expect(await codeOf(() => removeUser(w.accounts, w.admin.caller, w.admin.id))).toBe('conflict');
    updateUser(w.accounts, w.admin.caller, ben.id, { suspended: false });
    expect(await stop()).toBe('none');
  });
  it('who owns a workspace stays, directly or through a group', async () => {
    const w = await withAdmin();
    const [ben, cleo] = [await add(w, 'Ben'), await add(w, 'Cleo')];
    const [direct, shared] = [addWorkspace(w), addWorkspace(w)];
    const owners = createGroup(w.accounts, w.admin.caller, 'Owners').id;
    updateGroup(w.accounts, w.admin.caller, owners, { userIds: [cleo.id] });
    grantRole(w, ben.id, direct, 'owner');
    grantRole(w, owners, shared, 'owner');
    expect(await codeOf(() => removeUser(w.accounts, w.admin.caller, ben.id))).toBe('conflict');
    expect(count(w, 'SELECT count(*) AS n FROM role_grants WHERE principal_id = ?', ben.id)).toBe(1);
    expect(await codeOf(() => updateUser(w.accounts, w.admin.caller, cleo.id, { suspended: true }))).toBe('conflict');
    expect(await codeOf(() => updateGroup(w.accounts, w.admin.caller, owners, { userIds: [] }))).toBe('conflict');
    expect(await codeOf(() => removeGroup(w.accounts, w.admin.caller, owners))).toBe('conflict');
    expect(listGroups(w.accounts, w.admin.caller)[0]?.userIds).toEqual([cleo.id]);
    grantRole(w, ben.id, shared, 'none');
    expect(await codeOf(() => updateGroup(w.accounts, w.admin.caller, owners, { userIds: [ben.id] }))).toBe('conflict');
    expect(await codeOf(() => updateGroup(w.accounts, w.admin.caller, owners, { userIds: [ben.id, w.admin.id] }))).toBe('none');
    w.db.prepare("UPDATE workspaces SET deleted_at = 't' WHERE id = ?").run(direct);
    // It can be restored, and then it needs an Owner.
    expect(await codeOf(() => removeUser(w.accounts, w.admin.caller, ben.id))).toBe('conflict');
    grantRole(w, w.admin.id, direct, 'owner');
    expect(await codeOf(() => removeUser(w.accounts, w.admin.caller, ben.id))).toBe('none');
  });
});

describe('groups', () => {
  it('have unique names', async () => {
    const w = await withAdmin();
    const first = createGroup(w.accounts, w.admin.caller, ' Editors ').id;
    const second = createGroup(w.accounts, w.admin.caller, 'Clients').id;
    expect(await codeOf(() => createGroup(w.accounts, w.admin.caller, 'editors'))).toBe('conflict');
    expect(await codeOf(() => updateGroup(w.accounts, w.admin.caller, second, { name: 'EDITORS' }))).toBe('conflict');
    updateGroup(w.accounts, w.admin.caller, first, { name: 'editors' });
    expect(listGroups(w.accounts, w.admin.caller).map((one) => one.name)).toEqual(['Clients', 'editors']);
    const ben = await add(w, 'Ben');
    expect(await codeOf(() => createGroup(w.accounts, ben.caller, 'X'))).toBe('notAllowed');
    expect(await codeOf(() => listGroups(w.accounts, ben.caller))).toBe('notAllowed');
  });
  it('check everyone who joins or leaves with the complete list of their groups, and sign them out', async () => {
    const w = await withAdmin();
    const [ben, cleo, dan] = [await add(w, 'Ben'), await add(w, 'Cleo'), await add(w, 'Dan')];
    const [one, two] = [createGroup(w.accounts, w.admin.caller, 'One').id, createGroup(w.accounts, w.admin.caller, 'Two').id];
    updateGroup(w.accounts, w.admin.caller, one, { userIds: [ben.id, cleo.id] });
    updateGroup(w.accounts, w.admin.caller, two, { userIds: [cleo.id] });
    const open = [await signIn(w.accounts, tryAs(ben.email)), await signIn(w.accounts, tryAs(cleo.email))];
    w.asked.length = 0;
    updateGroup(w.accounts, w.admin.caller, two, { userIds: [ben.id, dan.id, dan.id] });
    const sorted = (ids: readonly string[]) => [...ids].sort();
    expect(w.asked.map(({ change }) => (change.kind === 'membership' ? [change.userId, sorted(change.groupIds)] : null)))
      .toEqual([[ben.id, sorted([one, two])], [dan.id, [two]], [cleo.id, [one]]]);
    expect([...open.map((session) => isOpen(w, { session })), isOpen(w, dan), isOpen(w, w.admin)]).toEqual([false, false, false, true]);
    expect(listGroups(w.accounts, w.admin.caller)[1]?.userIds).toEqual([ben.id, dan.id].sort());
  });
  it('add and remove only who is named, and keep what another admin did in between', async () => {
    const w = await withAdmin();
    const [ben, cleo, dan] = [await add(w, 'Ben'), await add(w, 'Cleo'), await add(w, 'Dan')];
    const { id } = createGroup(w.accounts, w.admin.caller, 'Editors');
    const now = () => listGroups(w.accounts, w.admin.caller)[0]!;
    updateGroup(w.accounts, w.admin.caller, id, { add: [ben.id, cleo.id] });
    const { revision } = now();
    updateGroup(w.accounts, w.admin.caller, id, { remove: [ben.id] });
    const session = await signIn(w.accounts, tryAs(cleo.email));
    updateGroup(w.accounts, w.admin.caller, id, { add: [dan.id], remove: [ben.id] });
    expect(now().userIds).toEqual([cleo.id, dan.id].sort());
    expect([isOpen(w, { session }), isOpen(w, dan)]).toEqual([true, false]);
    expect(await codeOf(() => updateGroup(w.accounts, w.admin.caller, id, { name: 'Late', add: [ben.id], ifRevision: revision }))).toBe('conflict');
    expect(now()).toMatchObject({ name: 'Editors', userIds: [cleo.id, dan.id].sort() });
    updateGroup(w.accounts, w.admin.caller, id, { add: [ben.id], ifRevision: now().revision });
    expect(now().userIds).toHaveLength(3);
    const reads = (body: object) => ROUTES.updateGroup.body.safeParse(body).success;
    expect([{ add: [ben.id], remove: [cleo.id] }, { add: [ben.id], remove: [ben.id] }, { add: [ben.id], userIds: [] }].map(reads)).toEqual([true, false, false]);
  });
  it('change nothing when one of several people may not join, and nobody leaves a group that limits them', async () => {
    const w = await withAdmin();
    const [ben, cleo] = [await add(w, 'Ben'), await add(w, 'Cleo')];
    const limited = createGroup(w.accounts, w.admin.caller, 'Limited').id;
    w.rule.exceeds = (change) => change.kind === 'membership' && change.userId === cleo.id && change.groupIds.includes(limited);
    expect(await codeOf(() => updateGroup(w.accounts, w.admin.caller, limited, { name: 'New', userIds: [ben.id, cleo.id] }))).toBe('notAllowed');
    expect(listGroups(w.accounts, w.admin.caller)).toMatchObject([{ name: 'Limited', userIds: [] }]);
    updateGroup(w.accounts, w.admin.caller, limited, { userIds: [ben.id] });
    w.rule.exceeds = (change) => change.kind === 'membership' && !change.groupIds.includes(limited);
    expect(await codeOf(() => updateGroup(w.accounts, w.admin.caller, limited, { userIds: [] }))).toBe('notAllowed');
    expect(await codeOf(() => removeGroup(w.accounts, w.admin.caller, limited))).toBe('notAllowed');
    expect(await codeOf(() => updateGroup(w.accounts, w.admin.caller, limited, { userIds: [ben.id, newId('user')] }))).toBe('notFound');
  });
  it('take their grants along when removed', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    const group = createGroup(w.accounts, w.admin.caller, 'Editors').id;
    updateGroup(w.accounts, w.admin.caller, group, { userIds: [ben.id] });
    grantRole(w, group, addWorkspace(w), 'editor');
    const session = await signIn(w.accounts, { ...tryAs(ben.email), password: PASSWORD });
    removeGroup(w.accounts, w.admin.caller, group);
    expect(count(w, 'SELECT count(*) AS n FROM role_grants WHERE principal_id = ?', group)).toBe(0);
    expect(isOpen(w, { session })).toBe(false);
    expect(auditOf(w, 'removeGroup')[0]?.details).toMatchObject({ name: 'Editors', left: [ben.id] });
  });
});
