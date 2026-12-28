import { AsyncLocalStorage } from 'node:async_hooks';
import { ENGLISH, localeFor, speakAs } from '@sharetable/shared';
import type { Language, Speech } from '@sharetable/shared';
import { WORDS } from '@sharetable/words/server';

const now = new AsyncLocalStorage<Speech>();
speakAs(() => now.getStore() ?? ENGLISH);

const SPEECHES: Readonly<Record<Language, Speech>> = { en: ENGLISH, de: { language: 'de', locale: localeFor('de'), words: WORDS.de }, fr: { language: 'fr', locale: localeFor('fr'), words: WORDS.fr } };
/** Whatever `work` says to people is in this language: that of a request, or of whoever gets a mail. Without it, as in everything that runs by itself, it is English. */
export const inLanguage = <T>(language: Language, work: () => T): T => now.run(SPEECHES[language], work);
