import { ENGLISH, languageAmong, localeFor, speakAs } from '@sharetable/shared';
import type { Language, Words } from '@sharetable/shared';

/** What was chosen in this browser. The choice of the account is copied here, so that the next start needs no second try. */
const PLACE = 'language';
const chosenHere = (): Language | null => { try { return languageAmong([localStorage.getItem(PLACE) ?? '']); } catch { return null; } };

const WORDS: Record<Language, () => Promise<Words>> = {
  en: () => Promise.resolve({}), de: () => import('@sharetable/words/web/de').then((all) => all.default), fr: () => import('@sharetable/words/web/fr').then((all) => all.default),
};
/** Whoever opens a form by its link gets only the words of that page. */
const FORM_WORDS: typeof WORDS = {
  en: WORDS.en, de: () => import('@sharetable/words/form/de').then((all) => all.default), fr: () => import('@sharetable/words/form/fr').then((all) => all.default),
};
let used: Language = 'en';
/** That of this page, for the whole time it is open. */
export const languageNow = (): Language => used;

/** Before anything of the app is loaded, so that every text can be said as soon as its file is there. A language that can't be loaded leaves the page in English. */
export async function startLanguage(isForm: boolean): Promise<void> {
  const language = chosenHere() ?? languageAmong(navigator.languages) ?? 'en';
  const words = await (isForm ? FORM_WORDS : WORDS)[language]().catch(() => null);
  if (words === null) return;
  used = language;
  document.documentElement.lang = language;
  const speech = { language, locale: localeFor(language, navigator.languages), words };
  speakAs(() => speech);
}
/**
 * From now on in this browser; null: as the browser itself. The page is loaded again if that changes something. false: nothing to change, or it can't be kept here,
 * and loading again would go on for ever.
 */
export function changeLanguage(next: Language | null): boolean {
  try { if (next === null) localStorage.removeItem(PLACE); else localStorage.setItem(PLACE, next); } catch { return false; }
  if (chosenHere() !== next || (next ?? languageAmong(navigator.languages) ?? 'en') === used) return false;
  location.reload();
  return true;
}
