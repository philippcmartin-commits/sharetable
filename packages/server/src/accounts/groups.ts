import { AppError, newId } from '@sharetable/shared';
import type { BodyOf, GroupView, Id, RightsChange } from '@sharetable/shared';
import { revisionOf } from '../data/revision.ts';
import { recorded } from './audit.ts';
import { callerId, missing, timeAt } from './context.ts';
import type { Accounts, Caller } from './context.ts';
import { requirePermission, requireWithin } from './permissions.ts';
import { endSessionsOf } from './sessions.ts';

export function listGroups(context: Accounts, caller: Caller): GroupView[] {
  requirePermission(context, caller, 'users.manage');
  return context.data.groups.list().map((group) => {
    const userIds = context.data.groups.members(group.id);
    return { ...group, userIds, revision: revisionOfGroup(group.name, userIds) };
  });
}

const revisionOfGroup = (name: string, userIds: readonly Id<'user'>[]): string => revisionOf([name, userIds.toSorted()]);

export function createGroup(context: Accounts, caller: Caller, name: string): { id: Id<'group'> } {
  const id = newId('group');
  return recorded(context, { userId: callerId(caller), action: 'createGroup', targetId: id, address: caller.address }, (note) => {
    note({ name });
    requirePermission(context, caller, 'users.manage');
    requireFreeName(context, name, id);
    context.data.groups.add({ id, name: name.trim(), createdAt: timeAt(context.clock()) });
    return { id };
  });
}

/** `add` and `remove` leave everyone else as they are. `userIds` is the complete new list instead. Whoever joins or leaves is signed out, except the caller here. */
export function updateGroup(context: Accounts, caller: Caller, groupId: Id<'group'>, changes: BodyOf<'updateGroup'>): void {
  recorded(context, { userId: callerId(caller), action: 'updateGroup', targetId: groupId, address: caller.address }, (note) => {
    const actor = requirePermission(context, caller, 'users.manage');
    const group = context.data.groups.byId(groupId);
    if (!group) throw missing();
    const members = context.data.groups.members(groupId);
    if (changes.ifRevision !== undefined && changes.ifRevision !== revisionOfGroup(group.name, members)) throw new AppError('conflict', 'Somebody else changed this group in the meantime.', { path: ['ifRevision'] });
    if (changes.name !== undefined && changes.name.trim() !== group.name) {
      requireFreeName(context, changes.name, groupId);
      note({ name: { from: group.name, to: changes.name.trim() } });
      context.data.groups.rename(groupId, changes.name.trim());
    }
    if (!changes.userIds && !changes.add && !changes.remove) return;
    const before = new Set(members);
    const after = new Set(changes.userIds ?? [...members, ...changes.add ?? []].filter((id) => !changes.remove?.includes(id)));
    const joining = [...after].filter((id) => !before.has(id));
    const leaving = [...before].filter((id) => !after.has(id));
    for (const userId of joining) {
      const user = context.data.users.byId(userId);
      if (!user || user.status === 'removed') throw missing();
    }
    requireWithin(context, actor, [
      ...joining.map((userId): RightsChange => ({ kind: 'membership', userId, groupIds: [...context.data.groups.ofUser(userId), groupId] })), ...withoutGroup(context, groupId, leaving),
    ]);
    context.keepHolders(() => {
      for (const userId of leaving) context.data.groups.leave(groupId, userId);
      for (const userId of joining) context.data.groups.join(groupId, userId);
    });
    endSessionsOf(context, [...joining, ...leaving], actor.sessionId);
    note({ joined: joining, left: leaving });
  });
}

/** Its grants and rules go with it. */
export function removeGroup(context: Accounts, caller: Caller, groupId: Id<'group'>): void {
  recorded(context, { userId: callerId(caller), action: 'removeGroup', targetId: groupId, address: caller.address }, (note) => {
    const actor = requirePermission(context, caller, 'users.manage');
    const group = context.data.groups.byId(groupId);
    if (!group) throw missing();
    const members = context.data.groups.members(groupId);
    note({ name: group.name, left: members });
    requireWithin(context, actor, withoutGroup(context, groupId, members));
    context.keepHolders(() => {
      context.data.groups.remove(groupId);
      context.data.holders.removePrincipal('group', groupId);
    });
    endSessionsOf(context, members, actor.sessionId);
  });
}

/** Leaving only takes rights away, unless the group carries a rule that limits the person. The access service knows. */
const withoutGroup = (context: Accounts, groupId: Id<'group'>, userIds: readonly Id<'user'>[]): RightsChange[] =>
  userIds.map((userId) => ({ kind: 'membership', userId, groupIds: context.data.groups.ofUser(userId).filter((id) => id !== groupId) }));
export function requireFreeName(context: Accounts, name: string, except: Id<'group'>): void {
  const other = context.data.groups.byName(name.trim());
  if (other && other.id !== except) throw new AppError('conflict', 'There is already a group with this name.', { path: ['name'] });
}
