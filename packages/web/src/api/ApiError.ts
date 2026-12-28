import { t } from '@sharetable/shared';
import type { ApiErrorBody, ApiErrorCode } from '@sharetable/shared';

/** What went wrong with a request. `offline`: no answer at all. `message` is written for people and can be shown. */
export class ApiError extends Error {
  readonly code: ApiErrorCode | 'offline';
  readonly path: readonly (string | number)[];
  /** Seconds. */ readonly retryAfter: number | null;
  constructor(code: ApiErrorCode | 'offline', message: string, path: readonly (string | number)[] = [], retryAfter: number | null = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code; this.path = path; this.retryAfter = retryAfter;
  }
}
export function errorFrom(status: number, body: unknown): ApiError {
  const error = (body as Partial<ApiErrorBody> | null)?.error;
  if (!error) return new ApiError('serverError', t('The server answered with an error ({status}).', { status }));
  const message = error.code === 'serverError' && error.requestId ? t('Something went wrong on the server. Its log has more under {request}.', { request: error.requestId }) : error.message;
  return new ApiError(error.code, message, error.path, error.retryAfter ?? null);
}
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : t('Something went wrong.'));
