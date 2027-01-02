import type { Id, UserView } from '@toastable/shared';
import type { UserStatus } from '../data/accounts/users.ts';
import { recorded } from './audit.ts';
import { callerId, missing } from './context.ts';
import type { Accounts, Caller } from './context.ts';
import { requirePermission, requireWithin } from './permissions.ts';
import { endAccess } from './sessions.ts';
import { isWaiting } from './readyMade.ts';
import { normalEmail } from './signIn.ts';
import { dropOwnTies } from './ways.ts';

export function listUsers(context: Accounts, caller: Caller): UserView[] {
  requirePermission(context, caller, 'users.manage');
  return context.data.users.list().flatMap((user) => {
    const { id, email, name, status, createdAt, totpSecretEncrypted } = user;
    return status === 'removed' ? [] : [{ id, email, name, status, createdAt, waits: isWaiting(context, user), secondFactor: totpSecretEncrypted !== null, groupIds: context.data.groups.ofUser(id) }];
  });
}

/** Rename, suspend or restore. Suspending ends everything the person could still use; restoring needs all their rights. */
export function updateUser(context: Accounts, caller: Caller, userId: Id<'user'>, changes: { name?: string | undefined; suspended?: boolean | undefined }): void {
  recorded(context, { userId: callerId(caller), action: 'updateUser', targetId: userId, address: caller.address }, (note) => {
    const actor = requirePermission(context, caller, 'users.manage');
    const user = context.data.users.byId(userId);
    if (!user || user.status === 'removed') throw missing();
    if (changes.name !== undefined && changes.name.trim() !== user.name) {
      note({ name: { from: user.name, to: changes.name.trim() } });
      context.data.users.rename(userId, changes.name.trim());
    }
    if (changes.suspended === true && user.status === 'active') {
      note({ suspended: true });
      context.keepHolders(() => { context.data.users.setStatus(userId, 'suspended'); });
      endAccess(context, userId);
      dropOwnTies(context, userId);
    }
    if (changes.suspended === false && user.status === 'suspended') {
      note({ suspended: false });
      requireWithin(context, actor, { kind: 'account', userId, action: 'restore' });
      context.data.users.setStatus(userId, 'active');
    }
  });
}

/**
 * For an admin whom nobody else may restore, because nobody else has all their rights. Only for a command on the server machine, never for a route.
 * False: no suspended account has this address.
 */
export function restoreOnServer(context: Accounts, email: string): boolean {
  const user = context.data.users.byEmail(normalEmail(email));
  if (user?.status !== 'suspended') return false;
  recorded(context, { userId: null, action: 'updateUser', targetId: user.id }, (note) => {
    note({ suspended: false, onServer: true });
    context.data.users.setStatus(user.id, 'active');
  });
  return true;
}

/** Nobody can undo it, so unlike suspending it needs all rights of the person. Records keep the user ID, and name and address stay for the history. The address can be invited again as a new person. */
export function removeUser(context: Accounts, caller: Caller, userId: Id<'user'>): void {
  recorded(context, { userId: callerId(caller), action: 'removeUser', targetId: userId, address: caller.address }, () => {
    const actor = requirePermission(context, caller, 'users.manage');
    const user = context.data.users.byId(userId);
    if (!user || user.status === 'removed') throw missing();
    requireWithin(context, actor, { kind: 'account', userId, action: 'remove' });
    context.keepHolders(() => {
      context.data.users.setStatus(userId, 'removed');
      context.data.groups.leaveAll(userId);
      context.data.holders.removePrincipal('user', userId);
    });
    // Their accounts at providers stay with them, so that nobody who was removed gets in as somebody new.
    endAccess(context, userId);
    context.data.secondFactor.turnOff(userId);
    // No password has this hash.
    context.data.users.setPassword(userId, '');
  });
}
