import { isLanguage } from '@sharetable/shared';
import type { Id, Language } from '@sharetable/shared';
import type { Accounts, Own } from './context.ts';

/** null: from now on that of the browser. The app loads itself again, and mails follow at once. */
export function chooseLanguage(context: Accounts, own: Own, language: Language | null): void { context.data.users.setLanguage(own.userId, language); }

/** For what is written to somebody who isn't there. */
export function languageOfPerson(context: Pick<Accounts, 'data'>, userId: Id<'user'>): Language {
  const user = context.data.users.byId(userId);
  return [user?.language, user?.languageSeen].find(isLanguage) ?? 'en';
}
