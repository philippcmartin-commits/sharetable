import { describe, expect, it } from 'vitest';
import {
  changePassword, createResetCodeOnServer, createResetLink, createToken, finishTotp, inviteInfo, inviteUser, removeGroup, removeUser, resetPassword, resolveToken, restoreOnServer, signIn, startTotp,
  updateGroup, updateSettings, updateUser,
} from '../../src/accounts/index.ts';
import { hashSecret } from '../../src/accounts/secrets.ts';
import { stepAt, totpCode } from '../../src/accounts/totp.ts';
import { everyone, principal, smallOffice } from '../access/world.ts';
import { together } from './together.ts';
import { DAY, HOME, MINUTE, OTHER_PASSWORD, PASSWORD, codeOf, fromBase32, person } from './world.ts';

describe('groups and rights', () => {
  async function office() {
    const all = together();
    const { world, add } = all;
    const places = smallOffice(world);
    const [owner, admin] = [await add('owner'), await add('admin')];
    world.grant(owner.id, places.ws, 'owner');
    world.permit(admin.id, null, 'users.manage');
    const staff = world.group();
    world.grant(staff, places.app, 'viewer');
    return { ...all, ...places, table: places.staff, owner, admin, staff };
  }
  it('nobody is added to a group that takes rights the actor lacks', async () => {
    const { world, accounts, app, owner, admin, staff } = await office();
    world.grant(admin.id, app, 'viewer');
    expect(await codeOf(() => updateGroup(accounts, admin.caller, staff, { userIds: [owner.id] }))).toBe('notAllowed');
    expect(world.can(owner.id, 'access.manage', app)).toBe(true);
    expect(await codeOf(() => updateGroup(accounts, admin.caller, staff, { userIds: [admin.id] }))).toBe('none');
  });
  it('an Owner of the workspace who is only a Viewer in a base through a group gets back in', async () => {
    const { world, accounts, ws, app, owner, staff } = await office();
    world.permit(owner.id, null, 'users.manage');
    expect(await codeOf(() => updateGroup(accounts, owner.caller, staff, { userIds: [owner.id] }))).toBe('none');
    expect(world.can(owner.id, 'access.manage', app)).toBe(false);
    const [grant] = world.store.roleGrantsAt(app);
    world.changes.revokeRole(owner.actor, ws, grant!.id);
    expect(world.can(owner.id, 'access.manage', app)).toBe(true);
  });
  it('removing someone does not open records to their colleagues', async () => {
    const { world, accounts, add, app, table, boss, admin } = await office();
    const other = await add('other');
    world.grant(admin.id, app, 'viewer');
    world.group(admin.id, other.id);
    const rule = world.recordRule(everyone, table, { match: 'all', items: [{ fieldId: boss, operator: 'isNoneOf', value: { actor: 'usersInMyGroups' } }] });
    expect(await codeOf(() => removeUser(accounts, admin.caller, other.id))).toBe('notAllowed');
    world.run('DELETE FROM record_rules WHERE id = ?', rule);
    expect(await codeOf(() => removeUser(accounts, admin.caller, other.id))).toBe('none');
  });
  it('a workspace in the trash keeps its last Owner', async () => {
    const { world, accounts, ws, owner, admin } = await office();
    world.trash('workspace', ws.id);
    expect(await codeOf(() => updateUser(accounts, admin.caller, owner.id, { suspended: true }))).toBe('conflict');
    world.permit(owner.id, null, 'users.manage');
    expect(await codeOf(() => removeUser(accounts, owner.caller, owner.id))).toBe('conflict');
    expect(world.store.roleGrantsAt(ws).some(({ principal: who }) => who.id === owner.id)).toBe(true);
  });
  it('a large group is filled and removed quickly, also when rules name colleagues', async () => {
    const { world, accounts, staff: group, table, name, boss, admin } = await office();
    const users = Array.from({ length: 1000 }, () => world.user());
    for (const named of [false, true]) {
      if (named) world.recordRule(everyone, table, { match: 'all', items: [{ fieldId: boss, operator: 'isAnyOf', value: { actor: 'usersInMyGroups' } }] });
      world.fieldRule(world.user(), name, 'hidden');
      const next = named ? world.group() : group;
      world.run('DELETE FROM role_grants WHERE principal_id = ?', next);
      const started = performance.now();
      updateGroup(accounts, admin.caller, next, { userIds: users });
      removeGroup(accounts, admin.caller, next);
      expect(performance.now() - started).toBeLessThan(1500);
    }
  });
});

describe('the first admin', () => {
  it('cannot be removed by someone with fewer rights, and is restored on the server machine', async () => {
    const { world, accounts, add, audit } = together();
    const [ada, max, bea] = [await add('ada'), await add('max'), await add('bea')];
    for (const permission of ['users.manage', 'settings.manage'] as const) world.permit(ada.id, null, permission);
    world.changes.grantInstallation(ada.actor, { principal: principal(max.id), permission: 'users.manage' });
    world.changes.grantInstallation(ada.actor, { principal: principal(bea.id), permission: 'settings.manage' });
    expect(await codeOf(() => removeUser(accounts, max.caller, ada.id))).toBe('notAllowed');
    expect(await codeOf(() => updateUser(accounts, max.caller, ada.id, { suspended: true }))).toBe('none');
    expect(await codeOf(() => updateUser(accounts, max.caller, ada.id, { suspended: false }))).toBe('notAllowed');
    expect(await codeOf(() => removeUser(accounts, max.caller, ada.id))).toBe('notAllowed');
    expect([restoreOnServer(accounts, ' ADA@example.com'), restoreOnServer(accounts, ada.email), restoreOnServer(accounts, 'nobody@example.com')]).toEqual([true, false, false]);
    expect(audit('updateUser')[0]).toMatchObject({ userId: null, targetId: ada.id, details: { result: 'done', suspended: false, onServer: true } });
    expect(await codeOf(() => signIn(accounts, { email: ada.email, password: PASSWORD, address: HOME }))).toBe('none');
    expect(world.can(ada.id, 'settings.manage', null)).toBe(true);
  });
});

describe('API tokens and their owner', () => {
  async function withToken() {
    const all = together();
    const { world, accounts, add } = all;
    const places = smallOffice(world);
    const [owner, ben] = [await add('owner'), await add('ben')];
    world.grant(owner.id, places.ws, 'owner');
    world.permit(owner.id, null, 'users.manage');
    world.grant(ben.id, places.app, 'editor');
    const { id } = world.changes.grantSeparate(owner.actor, places.app, { principal: principal(ben.id), scope: places.app, permission: 'token.create' });
    const { secret } = createToken(accounts, ben.caller, { name: 'Sync', baseIds: [places.app.id], canWrite: true });
    const works = (): boolean => { const actor = resolveToken(accounts, secret); return actor !== null && world.can(actor, 'record.update', places.staff); };
    expect(works()).toBe(true);
    return { ...all, ...places, owner, ben, permission: id, works };
  }
  it('stop in a base where the owner may not create tokens any more', async () => {
    const { world, app, owner, ben, permission, works } = await withToken();
    world.changes.revokeSeparate(owner.actor, app, permission);
    expect(works()).toBe(false);
    world.permit(ben.id, app, 'token.create');
    expect(works()).toBe(true);
  });
  it('go with a password reset', async () => {
    const { accounts, owner, ben, works } = await withToken();
    await resetPassword(accounts, { secret: createResetLink(accounts, owner.caller, ben.id).secret, password: OTHER_PASSWORD, address: HOME });
    expect(works()).toBe(false);
  });
  it('stop while a second factor is required that the owner has not set up', async () => {
    const { accounts, owner, ben, works, world } = await withToken();
    world.permit(owner.id, null, 'settings.manage');
    updateSettings(accounts, owner.caller, { requireSecondFactor: true });
    expect(works()).toBe(false);
    finishTotp(accounts, ben.own, totpCode(fromBase32(startTotp(accounts, ben.own).secret), stepAt(accounts.clock())));
    expect(works()).toBe(true);
  });
  it('stay when the password is changed, unless the person wants them gone', async () => {
    const { accounts, ben, works, audit } = await withToken();
    await changePassword(accounts, ben.own, OTHER_PASSWORD);
    expect(works()).toBe(true);
    await changePassword(accounts, ben.own, PASSWORD, true);
    expect(works()).toBe(false);
    expect(audit('changePassword').map(({ details }) => details['accessRemoved'])).toEqual([true, undefined]);
  });
});

describe('what an intruder with the password leaves behind', () => {
  async function intruder() {
    const all = together();
    const { world, accounts, add } = all;
    const { ws, app } = smallOffice(world);
    const [admin, ben, cleo] = [await add('admin'), await add('ben'), await add('cleo')];
    world.grant(admin.id, ws, 'owner');
    world.permit(admin.id, null, 'users.manage');
    const { deviceSecret, ...session } = await signIn(accounts, { email: admin.email, password: PASSWORD, address: '10.0.0.66' });
    const evil = person(admin.email, session);
    const [invite, reset] = [inviteUser(accounts, evil.caller, { email: 'evil@example.com', groupIds: [] }), createResetLink(accounts, evil.caller, ben.id)];
    // Someone else's invite is not touched.
    world.permit(cleo.id, null, 'users.manage');
    const other = inviteUser(accounts, cleo.caller, { email: 'new@example.com', groupIds: [] });
    const { secret: token } = createToken(accounts, evil.caller, { name: 'x', baseIds: [app.id], canWrite: true });
    const left = async () => ({
      session: all.isOpen(evil.session), token: resolveToken(accounts, token) !== null,
      browser: accounts.data.devices.isKnown(admin.id, hashSecret(deviceSecret), ''),
      invite: await codeOf(() => inviteInfo(accounts, invite.secret)), reset: await codeOf(() => resetPassword(accounts, { secret: reset.secret, password: OTHER_PASSWORD, address: HOME })),
      other: await codeOf(() => inviteInfo(accounts, other.secret)),
    });
    return { ...all, admin, left };
  }
  const nothing = { session: false, token: false, browser: false, invite: 'notFound', reset: 'notFound', other: 'none' };
  it('is gone after a reset', async () => {
    const { accounts, admin, left } = await intruder();
    await resetPassword(accounts, { secret: createResetCodeOnServer(accounts, admin.email)!.secret, password: OTHER_PASSWORD, address: HOME });
    expect(await left()).toEqual(nothing);
  });
  it('is gone after a change of the password if the person says so, and only the sessions otherwise', async () => {
    const first = await intruder();
    await changePassword(first.accounts, first.admin.own, OTHER_PASSWORD, true);
    expect(await first.left()).toEqual(nothing);
    const second = await intruder();
    await changePassword(second.accounts, second.admin.own, OTHER_PASSWORD);
    expect(await second.left()).toEqual({ session: false, token: true, browser: true, invite: 'none', reset: 'none', other: 'none' });
  });
  it('a stolen cookie of the very session that changes the password stops working', async () => {
    const { accounts, admin, isOpen } = await intruder();
    const renewed = await changePassword(accounts, admin.own, OTHER_PASSWORD);
    expect([isOpen(admin.session), isOpen(renewed)]).toEqual([false, true]);
  });
});

describe('a clock that was wrong', () => {
  it('does not block codes for good after it is put right', async () => {
    const { accounts, add, wait } = together();
    const ben = await add('ben');
    const key = fromBase32(startTotp(accounts, ben.own).secret);
    const code = () => totpCode(key, stepAt(accounts.clock()));
    finishTotp(accounts, ben.own, code());
    const enter = (one = code()) => codeOf(() => signIn(accounts, { email: ben.email, password: PASSWORD, code: one, address: HOME }));
    wait(400 * DAY);
    expect(await enter()).toBe('none');
    wait(-400 * DAY + MINUTE);
    const used = code();
    expect(await enter(used)).toBe('none');
    expect(await enter(used)).toBe('secondFactorNeeded');
  });
  it('a reset does not clear the counter for wrong codes', async () => {
    const { accounts, add } = together();
    const ben = await add('ben');
    const key = fromBase32(startTotp(accounts, ben.own).secret);
    finishTotp(accounts, ben.own, totpCode(key, stepAt(accounts.clock())));
    for (let n = 0; n < 5; n += 1) await codeOf(() => signIn(accounts, { email: ben.email, password: PASSWORD, code: '000000', address: `10.0.1.${n}` }));
    await resetPassword(accounts, { secret: createResetCodeOnServer(accounts, ben.email)!.secret, password: OTHER_PASSWORD, address: HOME });
    expect(await codeOf(() => signIn(accounts, { email: ben.email, password: OTHER_PASSWORD, code: '000000', address: HOME }))).toBe('tooManyRequests');
  });
});
