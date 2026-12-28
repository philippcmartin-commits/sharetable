import { t, tCount } from '@sharetable/shared';
import type { AirtableLook } from '@sharetable/shared';

/** Where one makes a token, and deletes it again. */
export const TOKEN_PAGE = 'https://airtable.com/create/tokens';
export const RIGHTS = [
  { right: 'schema.bases:read', what: t('tables, fields and views') }, { right: 'data.records:read', what: t('records and files') }, { right: 'data.recordComments:read', what: t('comments, only if you want them') },
] as const;

/** null: it can be one. Only Airtable knows whether it is right. The text itself is never in the message. */
export function tokenProblem(token: string): string | null {
  const text = token.trim();
  if (text === '') return t('Paste the token here.');
  return /^[A-Za-z0-9._-]{10,200}$/.test(text) ? null : t('This is not a whole token. It is one long word of letters, digits and a dot, and begins with “pat”.');
}
export function automationsText(automations: AirtableLook['automations']): string {
  if (automations === null) return t('Automations stay behind: Airtable doesn’t show them to this token, so nobody can say here how many there are. Look into the base there, and build the ones you need again.');
  if (automations === 0) return t('The base has no automations.');
  return tCount(automations, '{count} automation comes along, switched off, as far as it is not listed below.', '{count} automations come along, switched off, as far as they are not listed below.');
}
/** How long comments take, for a number that is easy to compare with. How many there are, nobody knows before. */
export function commentTime(commentedPerSecond: number): string {
  const minutes = Math.max(1, Math.round(1000 / commentedPerSecond / 60));
  return tCount(minutes, 'Airtable gives them out record by record, about {perSecond} a second. For 1,000 records with comments that is about {count} minute.',
    'Airtable gives them out record by record, about {perSecond} a second. For 1,000 records with comments that is about {count} minutes.', { perSecond: commentedPerSecond });
}
export const recordTime = (recordsPerSecond: number): string =>
  t('Airtable gives out about {number} records a second. It doesn’t say beforehand how many there are, and files take time of their own.', { number: recordsPerSecond });

/** What stands in the way of a start. null: nothing. */
export const cantStart = ({ mayRead }: Pick<AirtableLook, 'mayRead'>): string | null =>
  (mayRead.records === false ? t('This token may not read records, so nothing can be moved. Give it the right data.records:read in Airtable, then go back and look again.') : null);
export const mayComment = ({ mayRead }: Pick<AirtableLook, 'mayRead'>): boolean => mayRead.comments !== false;
