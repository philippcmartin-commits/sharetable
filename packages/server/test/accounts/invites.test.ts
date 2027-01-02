import { describe, expect, it } from 'vitest';
import { acceptInvite, cleanUp, createGroup, inviteInfo, inviteUser, listUsers, removeGroup, updateUser } from '../../src/accounts/index.ts';
import { DAY, HOME, PASSWORD, add, auditOf, codeOf, grantInstallation, isOpen, withAdmin } from './world.ts';
import type { World } from './world.ts';

const accept = (w: World, secret: string) => acceptInvite(w.accounts, { secret, name: 'Cleo', password: PASSWORD, address: HOME });
const look = (w: World, secret: string) => codeOf(() => inviteInfo(w.accounts, secret));

describe('invites', () => {
  it('create an account with its groups, once', async () => {
    const w = await withAdmin();
    const group = createGroup(w.accounts, w.admin.caller, 'Editors').id;
    const { secret } = inviteUser(w.accounts, w.admin.caller, { email: 'Cleo@Example.com', groupIds: [group, group] });
    expect(JSON.stringify(w.db.prepare('SELECT * FROM account_links').all())).not.toContain(secret);
    expect(inviteInfo(w.accounts, secret)).toEqual({ email: 'cleo@example.com', to: null, hasAccount: false, name: null });
    const results = await Promise.allSettled([accept(w, secret), accept(w, secret)]);
    expect(results.map((one) => one.status).sort()).toEqual(['fulfilled', 'rejected']);
    const session = results.flatMap((one) => (one.status === 'fulfilled' ? [one.value] : []))[0];
    expect(session && isOpen(w, { session })).toBe(true);
    expect(listUsers(w.accounts, w.admin.caller)).toContainEqual(expect.objectContaining({ email: 'cleo@example.com', name: 'Cleo', groupIds: [group] }));
    expect([await look(w, secret), await codeOf(() => accept(w, secret))]).toEqual(['notFound', 'notFound']);
    expect(auditOf(w, 'acceptInvite')).toContainEqual(expect.objectContaining({ userId: session?.userId, details: { result: 'done', invitedBy: w.admin.id, groupIds: [group] } }));
  });
  it('expire after 7 days and are replaced by a newer one', async () => {
    const w = await withAdmin();
    const invite = () => inviteUser(w.accounts, w.admin.caller, { email: 'cleo@example.com', groupIds: [] }).secret;
    const [old, late] = [invite(), invite()];
    expect([await look(w, old), await look(w, late)]).toEqual(['notFound', 'none']);
    w.wait(7 * DAY - 1);
    expect(await look(w, late)).toBe('none');
    w.wait(1);
    expect([await look(w, late), await codeOf(() => accept(w, late))]).toEqual(['notFound', 'notFound']);
    cleanUp(w.accounts);
    expect(w.db.prepare('SELECT count(*) AS n FROM account_links').get()).toEqual({ n: 0 });
  });
  it('need users.manage and a free address', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    expect(await codeOf(() => inviteUser(w.accounts, ben.caller, { email: 'cleo@example.com', groupIds: [] }))).toBe('notAllowed');
    expect(await codeOf(() => inviteUser(w.accounts, w.admin.caller, { email: 'BEN@example.com', groupIds: [] }))).toBe('conflict');
    expect(await codeOf(() => inviteUser(w.accounts, w.admin.caller, { email: 'cleo@example.com', groupIds: ['grpAAAAAAAAAAAAAA'] }))).toBe('notFound');
  });
  it('are checked against the rights of the inviter when made and when accepted', async () => {
    const w = await withAdmin();
    const ben = await add(w, 'Ben');
    grantInstallation(w, ben.id, 'users.manage');
    const group = createGroup(w.accounts, w.admin.caller, 'Salaries').id;
    const input = { email: 'cleo@example.com', groupIds: [group] };
    const refuseBen: World['rule']['exceeds'] = (change, actor) => change.kind === 'membership' && change.groupIds.includes(group) && actor.kind === 'user' && actor.userId === ben.id;
    w.rule.exceeds = refuseBen;
    expect(await codeOf(() => inviteUser(w.accounts, ben.caller, input))).toBe('notAllowed');
    w.rule.exceeds = () => false;
    const { secret } = inviteUser(w.accounts, ben.caller, input);
    w.rule.exceeds = refuseBen;
    expect(await codeOf(() => accept(w, secret))).toBe('notFound');
    expect(w.accounts.data.users.byEmail('cleo@example.com')).toBeNull();
    w.rule.exceeds = () => false;
    expect(await codeOf(() => accept(w, secret))).toBe('none');
  });
  it('stop working when the inviter may not invite any more, is suspended, or a group is gone', async () => {
    const w = await withAdmin();
    const [ben, dan] = [await add(w, 'Ben'), await add(w, 'Dan')];
    for (const one of [ben, dan]) grantInstallation(w, one.id, 'users.manage');
    const group = createGroup(w.accounts, w.admin.caller, 'Limited').id;
    const byBen = inviteUser(w.accounts, ben.caller, { email: 'one@example.com', groupIds: [] }).secret;
    const byDan = inviteUser(w.accounts, dan.caller, { email: 'two@example.com', groupIds: [] }).secret;
    const withGroup = inviteUser(w.accounts, w.admin.caller, { email: 'three@example.com', groupIds: [group] }).secret;
    w.db.prepare('DELETE FROM separate_grants WHERE principal_id = ?').run(ben.id);
    updateUser(w.accounts, w.admin.caller, dan.id, { suspended: true });
    updateUser(w.accounts, w.admin.caller, dan.id, { suspended: false });
    removeGroup(w.accounts, w.admin.caller, group);
    for (const secret of [byBen, byDan, withGroup]) expect(await codeOf(() => accept(w, secret))).toBe('notFound');
  });
});
