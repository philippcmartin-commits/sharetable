import { LANGUAGES, locale, speech, t } from '@sharetable/shared';
import type { Language } from '@sharetable/shared';
import { inLanguage } from '../language/inLanguage.ts';
import { nameInMail } from './wording.ts';

interface Said { subject: string; text: string }
const paragraphs = (...parts: string[]): string => `${parts.join('\n\n')}\n`;
/** With the zone, because whoever reads it may be in another one than the server. */
const moment = (at: string, timeZone: string): string => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZoneName: 'short', timeZone }).format(new Date(at));

/** To somebody whose language nobody knows. So it is in that of whoever invites, and says in each other one what it is. */
export function inviteMail({ by, page, place, link, isOnlyHere, until, zone }: {
  by: string;
  /** The interface the invite is to. Somebody from outside knows that one, and not the installation behind it. */ page: string | null;
  /** What the installation calls itself, or nothing. */ place: string; link: string; /** The link begins with `localhost`. */ isOnlyHere: boolean; until: string; zone: string;
}): Said {
  const who = nameInMail(by);
  const others = (Object.keys(LANGUAGES) as Language[]).filter((language) => language !== speech().language);
  return {
    subject: page === null ? t('{who} invites you to ShareTable', { who }) : t('{who} invites you to “{place}”', { who, place: nameInMail(page) }),
    text: paragraphs(
      page !== null
        ? t('{who} invites you to “{place}”. Create your account here:', { who, place: nameInMail(page) })
        : place === ''
          ? t('{who} invites you to ShareTable, where a team keeps its tables. Create your account here:', { who })
          : t('{who} invites you to “{place}”. It runs with ShareTable, where a team keeps its tables. Create your account here:', { who, place: nameInMail(place) }),
      `  ${link}`,
      ...(isOnlyHere ? [t('It opens only on the computer that ShareTable runs on.')] : []),
      t('The link works once, until {when}. If you don’t know who invites you, you don’t have to do anything.', { when: moment(until, zone) }),
      `--\n${others.map((language) => inLanguage(language, () => t('This email invites you to ShareTable. Create your account with the link above, until {when}.', { when: moment(until, zone) }))).join('\n')}`,
    ),
  };
}
const newPassword = (): string => t('Set a new password for ShareTable');
export const newPasswordMail = ({ by, link, until, zone }: { by: string | null; link: string; until: string; zone: string }): Said => ({
  subject: newPassword(),
  text: paragraphs(
    by === null ? t('This is a link to set a new password for your account in ShareTable:') : t('{who} has made a link for you to set a new password for your account in ShareTable:', { who: nameInMail(by) }),
    `  ${link}`,
    t('The link works once, until {when}. Until you use it, your password stays as it is.', { when: moment(until, zone) }),
  ),
});
export const forgottenMail = (link: string): Said => ({
  subject: newPassword(),
  text: paragraphs(
    t('Somebody asked for a new password for your account in ShareTable. If that was you, set it here:'),
    `  ${link}`,
    t('The link works once and for one hour. If it wasn’t you, you don’t have to do anything: your password stays as it is.'),
  ),
});
/** `providers`: names that an admin has given them. */
export const noPasswordMail = (providers: readonly string[], app: string): Said => ({
  subject: t('How you sign in to ShareTable'),
  text: paragraphs(
    t('Somebody asked for a new password for your account in ShareTable. Your account has no password.'),
    ...(providers.length === 0 ? [t('Ask an admin for a link to set one.')] : [t('You sign in with a provider. Choose this on the page to sign in:'), `${providers.map((name) => `- ${nameInMail(name)}`).join('\n')}\n\n  ${app}/`]),
    t('If it wasn’t you who asked, you don’t have to do anything.'),
  ),
});
export const askAdminMail = (): Said => ({
  subject: t('A new password for ShareTable'),
  text: paragraphs(
    t('Somebody asked for a new password for your account in ShareTable. For your account there is no link by email, because it manages people, settings or access, and whoever can read your emails could take over all of it.'),
    t('Ask another admin for a link. If there is none, whoever looks after the server can make a code there.'),
    t('If it wasn’t you who asked, you don’t have to do anything: your password stays as it is.'),
  ),
});
export const passwordChangedMail = (): Said => ({
  subject: t('Your password for ShareTable was changed'),
  text: paragraphs(
    t('The password of your account in ShareTable was changed. If that was you, everything is fine.'),
    t('If it wasn’t you, tell an admin at once. They can suspend the account until you have a new password.'),
  ),
});
