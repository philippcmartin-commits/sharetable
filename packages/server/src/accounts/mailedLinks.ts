import { AppError } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import type { LinkRow } from '../data/accounts/links.ts';
import type { UserRow } from '../data/accounts/users.ts';
import type { Accounts } from './context.ts';
import { openInviteAgain } from './invites.ts';
import { openResetAgain } from './passwords.ts';
import { hashSecret, newSecret } from './secrets.ts';

/** `secret`: only for the mail that is sent now. It is stored nowhere. */
interface Mailed { link: LinkRow; secret: string }

/** null: it was used, withdrawn, is too old, or whoever made it may not any more. */
export const mailedInvite = (context: Accounts, linkId: Id<'invite'>): Mailed | null => withSecret(context, 'invite', () => openInviteAgain(context, linkId));
export function mailedReset(context: Accounts, linkId: Id<'invite'>): (Mailed & { user: UserRow }) | null {
  let user: UserRow | null = null;
  const mailed = withSecret(context, 'reset', () => { const open = openResetAgain(context, linkId); user = open.user; return open.link; });
  return mailed && user && { ...mailed, user };
}
/** Each try to send has a secret of its own, and the one before opens nothing any more. */
function withSecret(context: Accounts, kind: LinkRow['kind'], find: () => LinkRow): Mailed | null {
  return context.data.transaction(() => {
    let link: LinkRow;
    try { link = find(); } catch (error) { if (error instanceof AppError) return null; throw error; }
    const secret = newSecret(kind);
    context.data.links.setMailSecret(link.id, hashSecret(secret));
    return { link, secret };
  });
}
/** The mail didn't go out. Whoever saw it on the way can't use it. */
export function forgetMailed(context: Accounts, linkId: Id<'invite'>): void { context.data.transaction(() => { context.data.links.setMailSecret(linkId, null); }); }
