import { AppError } from '@sharetable/shared';
import type { Id, TiesAnswer } from '@sharetable/shared';
import { recorded } from '../accounts/audit.ts';
import { missing } from '../accounts/context.ts';
import type { Own } from '../accounts/context.ts';
import { requireOwn } from '../accounts/sessions.ts';
import { canUsePassword, hasPassword } from '../accounts/ways.ts';
import type { Sso } from './context.ts';

/** The accounts of providers that open the own one. */
export function listTies({ accounts }: Pick<Sso, 'accounts'>, own: Own): TiesAnswer {
  const { user } = requireOwn(accounts, own);
  const names = new Map(accounts.data.sso.providers.list().map(({ id, name }) => [id, name]));
  return {
    hasPassword: hasPassword(user),
    ties: accounts.data.sso.ties.ofUser(user.id).map(({ id, providerId, email, via, createdAt, lastUsedAt }) => ({ id, provider: { id: providerId, name: names.get(providerId) ?? '' }, email, via, createdAt, lastUsedAt })),
  };
}
/** Ends all other sessions, because one of them may have come in with it. */
export function removeTie({ accounts }: Pick<Sso, 'accounts'>, own: Own, tieId: Id<'tie'>): void {
  const { sso: { ties, providers }, sessions } = accounts.data;
  recorded(accounts, { userId: own.userId, action: 'removeTie', targetId: own.userId, address: own.address }, (note) => {
    const { user } = requireOwn(accounts, own);
    const all = ties.ofUser(user.id);
    const tie = all.find(({ id }) => id === tieId);
    if (!tie) throw missing();
    if (all.length === 1 && !canUsePassword(accounts, user)) throw new AppError('conflict', 'This is your only way in. Connect another account first, or set a password.');
    note({ provider: providers.byId(tie.providerId)?.name ?? null });
    ties.remove(tie.id);
    sessions.removeOfUser(user.id, own.sessionId);
  });
}
