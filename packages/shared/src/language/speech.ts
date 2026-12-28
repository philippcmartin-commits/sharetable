import type { Language } from './languages.ts';

/** `count` chooses between the forms for one and for many. */
type Values = Readonly<Record<string, string | number | Said>>;
/** A text that is not in a language yet: to keep, to send on, or for whoever reads it later. One without values is simply its English. */
export type Said = string | { readonly text: string; readonly values: Values; readonly one?: string };
type Forms = Readonly<Partial<Record<Intl.LDMLPluralRule, string>>>;
/** The English text is the key. A text in English and one that nobody has translated yet stand for themselves. */
export type Words = Readonly<Record<string, string | Forms>>;
export interface Speech { readonly language: Language; readonly locale: string; readonly words: Words }

export const ENGLISH: Speech = { language: 'en', locale: 'en-GB', words: {} };
let now: () => Speech = () => ENGLISH;
/** The app sets it once, before anything else is loaded. The server asks whose request it is. */
export const speakAs = (speech: () => Speech): void => { now = speech; };
export const speech = (): Speech => now();
export const locale = (): string => now().locale;

/** Says which meaning a short word has, where English has one word for two: "Open|state". People never see it. */
const MEANING = /\|[a-z ]+$/;
const formatted = new Map<string, Intl.NumberFormat>();
function numberIn(locale: string, value: number): string {
  const format = formatted.get(locale) ?? new Intl.NumberFormat(locale);
  formatted.set(locale, format);
  return format.format(value);
}
/** The text in this language with its places still open. */
export function wordsFor({ text, one, count }: { text: string; one?: string | undefined; count?: unknown }, { locale, words }: Speech): string {
  const found = Object.hasOwn(words, text) ? words[text] : undefined;
  if (typeof found === 'string') return found;
  const form = typeof count === 'number' ? new Intl.PluralRules(found ? locale : 'en').select(count) : 'other';
  return found?.[form] ?? found?.other ?? (form === 'one' && one !== undefined ? one : text).replace(MEANING, '');
}
/** A place that has no value stays as it is: some texts show braces, for example of a formula. */
const fill = (text: string, values: Values, speech: Speech): string => text.replace(/\{(\w+)\}/g, (place, name: string) => {
  const value = Object.hasOwn(values, name) ? values[name] : undefined;
  return value === undefined ? place : typeof value === 'number' ? numberIn(speech.locale, value) : typeof value === 'string' ? value : spoken(value, speech);
});

/** Puts it into words, in the language of whoever is asking. What people wrote themselves goes in as a value of type text and stays as it is. */
export function spoken(said: Said, speech: Speech = now()): string {
  if (typeof said === 'string') return wordsFor({ text: said }, speech);
  return fill(wordsFor({ text: said.text, one: said.one, count: said.values['count'] }, speech), said.values, speech);
}
export function phrase(text: string): string;
export function phrase(text: string, values?: Values): Said;
export function phrase(text: string, values?: Values): Said { return values ? { text, values } : text; }
/** For one and for many. `{count}` is there by itself. */
export const phraseCount = (count: number, one: string, text: string, values: Values = {}): Said => ({ text, one, values: { ...values, count } });

/** A text on the screen. `tools/check-texts.ts` finds these calls and looks for the translations, so the text has to stand here as it is. */
export const t = (text: string, values?: Values): string => spoken(phrase(text, values));
export const tCount = (count: number, one: string, text: string, values?: Values): string => spoken(phraseCount(count, one, text, values));
/** "a, b and c" */
export const list = (parts: readonly string[], type: 'conjunction' | 'disjunction' = 'conjunction'): string => new Intl.ListFormat(now().locale, { type }).format(parts);
