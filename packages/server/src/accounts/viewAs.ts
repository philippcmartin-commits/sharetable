import { AppError } from '@sharetable/shared';
import type { Id, ViewingPlan } from '@sharetable/shared';
import { recorded } from './audit.ts';
import { callerId, missing } from './context.ts';
import type { Accounts, Caller, Own } from './context.ts';

/** From the next request on, the session's actor has `viewingAs`. Reading only and only in this base; the access rules see to that. */
export function startViewAs(context: Accounts, caller: Caller, baseId: Id<'base'>, userId: Id<'user'>): void {
  recorded(context, { userId: callerId(caller), action: 'viewAsUser', targetId: userId, address: caller.address }, (note) => {
    note({ baseId });
    const { actor } = caller;
    if (actor.kind !== 'user' || actor.viewingAs) throw new AppError('notAllowed', 'You are not allowed to do this.');
    const scope = { level: 'base', id: baseId } as const;
    if (!context.access.can(actor, 'access.manage', scope).allowed) {
      throw context.access.can(actor, 'record.read', scope).allowed ? new AppError('notAllowed', 'You are not allowed to do this.') : missing();
    }
    if (context.data.users.byId(userId)?.status !== 'active') throw missing();
    context.data.sessions.viewAs(actor.sessionId, { userId, baseId });
  });
}

/** The same as somebody who isn't there yet, on one interface: before an invite goes out. Nothing is made for it. */
export function startPreview(context: Accounts, caller: Caller, { userId, baseId, interfaceId, ...plan }: ViewingPlan): void {
  recorded(context, { userId: callerId(caller), action: 'previewSharing', targetId: interfaceId, address: caller.address }, (note) => {
    // A condition can have values from records in it, so the log only says for which tables there is one.
    note({ baseId, role: plan.role, groupId: plan.groupId, limits: plan.limits.map((limit) => limit.tableId) });
    const { actor } = caller;
    if (actor.kind !== 'user' || actor.viewingAs) throw new AppError('notAllowed', 'You are not allowed to do this.');
    context.changes.needPreview(actor, { baseId, interfaceId }, plan);
    context.data.sessions.viewAs(actor.sessionId, { userId, baseId, interfaceId, ...plan });
  });
}

export function stopViewAs(context: Accounts, own: Own): void {
  context.data.sessions.viewAs(own.sessionId, null);
}
