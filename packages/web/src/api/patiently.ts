import { ApiError } from './ApiError.ts';

const MOST_TRIES = 5;
/** Longer than this nobody waits for. Limits for reading or for passwords can last an hour. */ const LONGEST_SECONDS = 90;
/** Waits as long as the server asks for when there were too many requests, and tries again. Of a request that was refused for that nothing was done, so nothing happens twice. */
export async function patiently<T>(work: () => Promise<T>): Promise<T> {
  for (let tries = 1; ; tries += 1) {
    try { return await work(); } catch (error) {
      const seconds = error instanceof ApiError && error.code === 'tooManyRequests' ? error.retryAfter ?? 5 : Infinity;
      if (tries >= MOST_TRIES || seconds > LONGEST_SECONDS) throw error;
      await new Promise((resolve) => { setTimeout(resolve, seconds * 1000); });
    }
  }
}
/** It failed because of the way there, the server or a session that is over, not because of what was asked for. The same request can work later. */
export const isPassing = (error: unknown): boolean => error instanceof ApiError && ['offline', 'notSignedIn', 'busy', 'tooManyRequests', 'serverError'].includes(error.code);
