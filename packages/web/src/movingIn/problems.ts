import { t, tCount } from '@sharetable/shared';
import { ApiError } from '../api/ApiError.ts';

const STAYS = t('What you entered stays here.');
const sentence = (text: string): string => (/[.?]$/.test(text) ? text : `${text}.`);
const again = (seconds: number | null): string => {
  if (seconds === null) return t('Try again in a moment.');
  return seconds < 90 ? tCount(seconds, 'Try again in {count} second.', 'Try again in {count} seconds.') : tCount(Math.ceil(seconds / 60), 'Try again in {count} minute.', 'Try again in {count} minutes.');
};

/** The same error, with what to do about it. */
export function helpful(error: unknown): unknown {
  if (!(error instanceof ApiError)) return error;
  const { code, message, path, retryAfter } = error;
  const say = (text: string): ApiError => new ApiError(code, text, path, retryAfter);
  switch (code) {
    case 'offline': return say(`${t('The server can’t be reached.')} ${STAYS} ${again(null)}`);
    case 'busy': case 'tooManyRequests': return say(`${sentence(message)} ${STAYS} ${again(retryAfter)}`);
    case 'serverError': return say(`${sentence(message)} ${STAYS}`);
    default: return say(sentence(message));
  }
}
export async function withHelp<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (error) { throw helpful(error); }
}
