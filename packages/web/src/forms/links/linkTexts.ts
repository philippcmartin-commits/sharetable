import { list, t, tCount } from '@toastable/shared';
import type { FormLinkView } from '@toastable/shared';

/** What strangers get beyond the questions, by the names people see. `missing`: questions that need an answer and can't be asked by link. */
export interface ShownByLink { records: readonly { name: string; table: string; /** What stands beside the names. */ beside?: string }[]; renamed: readonly string[]; missing: readonly string[] }
/** What has to be said before a link shows more than questions. */
export function warningsFor({ records, renamed, missing }: ShownByLink): string[] {
  return [
    ...(records.length > 0 ? [t('They can search and read names of records: {questions}. The question decides which.',
      { questions: list(records.map(({ name, table, beside }) => (beside ? t('“{name}” shows {table} with “{beside}”', { name, table, beside }) : t('“{name}” shows {table}', { name, table })))) })] : []),
    ...(renamed.length > 0 ? [t('They can find out how these fields are really called, because the address can bring answers: {names}.', { names: list(renamed) })] : []),
    ...(missing.length > 0 ? [[missing.length === 1 ? t('{names} needs an answer but can\'t be asked by link, so this can\'t be published.', { names: list(missing) })
      : t('{names} need answers but can\'t be asked by link, so this can\'t be published.', { names: list(missing) }), t('Fields for people never are, and links to records need to say which may be chosen.')].join(' ')] : []),
  ];
}
/** The link is open up to the end of a day, as the clock of this device shows it. */
export const endOfDay = (day: string): string => { const [year = 0, month = 1, date = 1] = day.split('-').map(Number); return new Date(year, month - 1, date + 1).toISOString(); };
export function lastDay(moment: string): string {
  const at = new Date(Date.parse(moment) - 1);
  return [at.getFullYear(), String(at.getMonth() + 1).padStart(2, '0'), String(at.getDate()).padStart(2, '0')].join('-');
}
export const answersText = ({ answers, mostAnswers }: Pick<FormLinkView, 'answers' | 'mostAnswers'>): string =>
  (mostAnswers === null ? tCount(answers, '1 answer', '{count} answers') : t('{count} of at most {most} answers', { count: answers, most: mostAnswers }));
export const stateOf = ({ isOn, problem }: Pick<FormLinkView, 'isOn' | 'problem'>): { text: string; isOpen: boolean } =>
  (!isOn ? { text: t('Switched off'), isOpen: false } : problem !== null ? { text: t('Closed. {problem}.', { problem }), isOpen: false } : { text: t('Open|state'), isOpen: true });
export const addressFor = (origin: string, secret: string): string => `${origin}/f#${secret}`;
/** Nobody else can open such an address. */
export const isOnlyHere = (hostname: string): boolean => /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(hostname);
