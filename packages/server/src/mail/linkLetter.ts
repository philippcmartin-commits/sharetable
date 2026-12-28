import type { Id, NetworkAnswer } from '@sharetable/shared';
import type { Accounts } from '../accounts/context.ts';
import { HOUR } from '../accounts/context.ts';
import { offerForgotten, takeBackForgotten } from '../accounts/forgotten.ts';
import { languageOfPerson } from '../accounts/language.ts';
import { forgetMailed, mailedInvite, mailedReset } from '../accounts/mailedLinks.ts';
import { linkAddress } from '../accounts/ways.ts';
import type { LinkMail } from '../data/mail/outbox.ts';
import type { UserRow } from '../data/accounts/users.ts';
import { inLanguage } from '../language/inLanguage.ts';
import { mailedInviteLink } from '../network/join.ts';
import { askAdminMail, forgottenMail, inviteMail, newPasswordMail, noPasswordMail, passwordChangedMail } from './linkWording.ts';

interface Letter { to: { address: string; name: string }; subject: string; text: string; /** It didn't go out: its link opens nothing any more. */ takeBack(): void }
interface From { accounts: Accounts; /** Of the server, for times. */ zone: string; /** What the installation calls itself. */ place: string; /** How others come here now. */ network(): NetworkAnswer }

/**
 * A mail with a link, or about a password, as it is sent now. The secret of the link is made here, goes into the text and is stored nowhere. null: there is nothing to
 * send any more, because the link was used or withdrawn, somebody lost a right, or mails or their address were switched off.
 */
export function letterOf({ accounts, zone, place, network }: From, { kind, userId, linkId, createdAt }: LinkMail): Letter | null {
  const user = userId && accounts.data.users.byId(userId);
  if (user && kind === 'passwordChanged') return user.status === 'active' ? toUser(accounts, user, passwordChangedMail) : null;
  const app = linkAddress(accounts);
  if (app === null) return null;
  const nameOf = (id: Id<'user'> | null): string | null => (id === null ? null : accounts.data.users.byId(id)?.name ?? null);
  const taking = (id: Id<'invite'>) => () => { forgetMailed(accounts, id); };
  if (kind === 'invite') {
    const mailed = linkId && mailedInvite(accounts, linkId);
    if (!mailed) return null;
    const { secret, link: { id, email, createdBy, expiresAt, interfaceId } } = mailed;
    const page = interfaceId && accounts.changes.nameForInvited(interfaceId);
    const said = inLanguage(createdBy ? languageOfPerson(accounts, createdBy) : 'en', () => inviteMail({ by: nameOf(createdBy) ?? '', page, place, ...mailedInviteLink(app, network(), secret), until: expiresAt, zone }));
    return { to: { address: email, name: '' }, ...said, takeBack: taking(id) };
  }
  if (kind === 'newPassword') {
    const mailed = linkId && mailedReset(accounts, linkId);
    if (!mailed) return null;
    const { secret, user: person, link: { id, createdBy, expiresAt } } = mailed;
    return toUser(accounts, person, () => newPasswordMail({ by: nameOf(createdBy), link: resetLink(app, secret), until: expiresAt, zone }), taking(id));
  }
  // The server was off, or the mail server was. Nobody waits for it any more, and it would look like the work of a stranger.
  if (!user || accounts.clock().getTime() - Date.parse(createdAt) >= HOUR) return null;
  const offered = offerForgotten(accounts, user.id);
  if (!offered) return null;
  switch (offered.way) {
    case 'link': return toUser(accounts, offered.user, () => forgottenMail(resetLink(app, offered.secret)), () => { takeBackForgotten(accounts, user.id); });
    case 'provider': return toUser(accounts, offered.user, () => noPasswordMail(offered.providers, app));
    case 'askAdmin': return toUser(accounts, offered.user, askAdminMail);
  }
}
const resetLink = (app: string, secret: string): string => `${app}/reset#${secret}`;
const toUser = (accounts: Accounts, { id, email, name }: UserRow, say: () => { subject: string; text: string }, takeBack = (): void => {}): Letter =>
  ({ to: { address: email, name }, ...inLanguage(languageOfPerson(accounts, id), say), takeBack });
