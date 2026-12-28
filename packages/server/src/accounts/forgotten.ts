import type { Id } from '@sharetable/shared';
import type { UserRow } from '../data/accounts/users.ts';
import { addressKey } from './addresses.ts';
import { writeAudit } from './audit.ts';
import { timeAt } from './context.ts';
import type { Accounts } from './context.ts';
import { countThisHour, thisHour } from './limits.ts';
import { addForgottenLink } from './passwords.ts';
import { forgottenWay, newPasswordByMail } from './ways.ts';

/** In an hour. `address`: questions from one address of the network, whatever comes of them. The others count mails. */
export const FORGOTTEN_PER_HOUR = { account: 1, address: 10, all: 100 } as const;

export interface Asked { email: string; address: string }
/**
 * Somebody has forgotten their password, or a stranger says so. Decides whether a mail goes out, and only the audit log learns why not. Never call it before the
 * answer is sent: how long it takes depends on whether there is such an account. True: a mail waits now.
 */
export function noteForgotten(context: Accounts, { email, address }: Asked): boolean {
  return context.data.transaction(() => {
    const user = context.data.users.byEmail(email);
    const place = addressKey(address);
    const [perAddress, perAccount, forAll] = [`forgotten:address:${place.network ?? place.own}`, `forgotten:account:${user?.id ?? ''}`, 'forgotten:all'];
    const isFull = (bucket: string, most: number): boolean => thisHour(context, bucket).count >= most;
    // The address as it was typed stays out: it is sometimes a password.
    const refused = (reason: string): false => { writeAudit(context, { userId: null, action: 'askNewPassword', targetId: user?.id ?? null, address, details: { result: 'failed', reason } }); return false; };
    if (isFull(perAddress, FORGOTTEN_PER_HOUR.address)) return refused('tooManyFromAddress');
    countThisHour(context, perAddress);
    if (!newPasswordByMail(context)) return refused('notOffered');
    if (!user) return refused(context.data.users.wasRemoved(email) ? 'removed' : 'unknownAddress');
    if (user.status !== 'active') return refused(user.status);
    if (isFull(perAccount, FORGOTTEN_PER_HOUR.account)) return refused('mailedThisHour');
    if (isFull(forAll, FORGOTTEN_PER_HOUR.all)) return refused('tooManyMails');
    countThisHour(context, perAccount);
    countThisHour(context, forAll);
    context.data.mails.queue({ kind: 'forgotten', userId: user.id }, timeAt(context.clock()));
    writeAudit(context, { userId: null, action: 'askNewPassword', targetId: user.id, address, details: { result: 'done', way: forgottenWay(context, user) } });
    return true;
  });
}

/** What the mail to somebody who forgot their password can offer, decided when it is sent. */
type Offered = { user: UserRow } & ({ way: 'link'; secret: string } | { way: 'provider'; providers: string[] } | { way: 'askAdmin' });
/** null: nothing any more. Makes the link, so the one of an earlier mail stops here. */
export function offerForgotten(context: Accounts, userId: Id<'user'>): Offered | null {
  return context.data.transaction(() => {
    const user = context.data.users.byId(userId);
    if (user?.status !== 'active' || !newPasswordByMail(context)) return null;
    const way = forgottenWay(context, user);
    if (way === 'askAdmin') return { user, way };
    if (way === 'link') return { user, way, secret: addForgottenLink(context, user).secret };
    const { providers, ties } = context.data.sso;
    return { user, way, providers: [...new Set(ties.ofUser(userId).flatMap(({ providerId }) => providers.byId(providerId)?.name ?? []))] };
  });
}
/** The mail with the link didn't go out. Whoever saw it on the way can't use it. */
export function takeBackForgotten(context: Accounts, userId: Id<'user'>): void { context.data.transaction(() => { context.data.links.dropOwnResetsFor(userId); }); }
