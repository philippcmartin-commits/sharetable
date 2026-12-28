/** Another one is a line here and a folder in `packages/words`. */
export const LANGUAGES = { en: 'English', de: 'Deutsch', fr: 'Français' } as const;
export type Language = keyof typeof LANGUAGES;
export const isLanguage = (value: unknown): value is Language => typeof value === 'string' && Object.hasOwn(LANGUAGES, value);

/** The first of these that the app speaks, as browsers list them: "de-AT" is German. */
export function languageAmong(wanted: readonly string[]): Language | null {
  for (const one of wanted) {
    const short = one.toLowerCase().split('-')[0];
    if (isLanguage(short)) return short;
  }
  return null;
}
/** How numbers, dates and lists are written. As in the person's own country if the browser says one of the same language. English without a country is written as in Europe. */
export function localeFor(language: Language, wanted: readonly string[] = []): string {
  const own = wanted.find((one) => one.includes('-') && languageAmong([one]) === language);
  return own ?? (language === 'en' ? 'en-GB' : language);
}
