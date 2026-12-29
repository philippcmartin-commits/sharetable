import { createHmac } from 'node:crypto';
import type { Id } from '@toastable/shared';
import type { Accounts } from './context.ts';
import { FILE_MS, isAhead } from './moments.ts';
import { sameText } from './secrets.ts';

/*
 * Addresses of the pictures of a look, for strangers with a link. A picture can't send the secret of the link, so the server signs its address for
 * a few minutes. Whoever has only the address still needs the link to be open: that is asked again each time.
 */
type Context = Pick<Accounts, 'clock' | 'encryptionKey'>;
/** `passwordHash`: with another password the old addresses are void. */
type Link = { id: Id<'formLink'> | Id<'viewLink'>; passwordHash?: string | null };

function signatureOf({ encryptionKey }: Context, link: Link, id: Id<'picture'>, until: string): string {
  const key = createHmac('sha256', encryptionKey).update('picture of a look').digest(); // no text
  return createHmac('sha256', key).update(JSON.stringify([link.id, link.passwordHash ?? null, id, until])).digest('base64url');
}
export function signPicture(context: Context, link: Link, id: Id<'picture'>): { until: string; proof: string } {
  const until = String((Math.floor(context.clock().getTime() / FILE_MS) + 2) * FILE_MS);
  return { until, proof: signatureOf(context, link, id, until) };
}
export const pictureFits = (context: Context, link: Link, id: Id<'picture'>, { until, proof }: { until: string; proof: string }): boolean =>
  isAhead(context, until, 2 * FILE_MS) && sameText(signatureOf(context, link, id, until), proof);
