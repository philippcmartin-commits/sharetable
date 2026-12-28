import { t } from '@sharetable/shared';
import { ApiError } from '../../api/ApiError.ts';
import type { Held } from './held.ts';

/** Its text goes to the extension, which shows it to people as it is. So it is in their language, and never has a name or a value that the extension didn't have already. */
export class NotHere extends Error {}

const WORDS: Partial<Record<ApiError['code'], string>> = {
  offline: t('The server can not be reached'), notAllowed: t('This person can not do that here'), notFound: t('This is gone, or this person can not see it'),
  invalidValue: t('A value does not fit its field'), conflict: t('Something else was changed at the same time'), tooLarge: t('This is too much at once'),
  tooManyRequests: t('Too many requests. Try again later'), readLimitReached: t('Too many records were read. Try again later'), busy: t('The server is busy. Try again later'),
  tooSlow: t('This took too long'), notSignedIn: t('Nobody is signed in any more'),
};
/** What the server says can name fields and records that aren't chosen here. So the extension gets a sentence of ours, and the key of the field if it has one. */
export function wordsFor(error: unknown, { fields }: Pick<Held, 'fields'>): NotHere {
  if (error instanceof NotHere) return error;
  const cause = error instanceof Error && error.cause instanceof ApiError ? error.cause : error;
  if (!(cause instanceof ApiError)) return new NotHere(t('This did not work'));
  const key = Object.entries(fields).find(([, all]) => all.some(({ id }) => cause.path.includes(id)))?.[0];
  if (cause.code === 'invalidValue' && key !== undefined) return new NotHere(t('This value does not fit the field "{field}"', { field: key }));
  return new NotHere(WORDS[cause.code] ?? t('This did not work'));
}
