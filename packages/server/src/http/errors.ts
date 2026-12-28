import { AppError, t, spoken } from '@sharetable/shared';
import type { ApiErrorBody } from '@sharetable/shared';

/** Fastify's own refusals: broken JSON, too large, unknown content type. */
function fromFramework(error: unknown): AppError | null {
  if (typeof error !== 'object' || error === null || !('statusCode' in error)) return null;
  const { statusCode } = error;
  if (statusCode === 413) return new AppError('tooLarge', 'This request is too large');
  if (statusCode === 414) return new AppError('invalidRequest', 'This address is too long');
  if (statusCode === 415) return new AppError('wrongFileType', 'This content type is not supported');
  return typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500 ? new AppError('invalidRequest', 'This request could not be read') : null;
}

/** Turns anything thrown into an answer. Everything unexpected becomes "serverError" with an ID and no details. */
export function errorAnswer(error: unknown, requestId: string): { status: number; body: ApiErrorBody; unexpected: boolean } {
  const known = error instanceof AppError ? error : fromFramework(error);
  if (!known || known.code === 'serverError') {
    return { status: 500, unexpected: true, body: { error: { code: 'serverError', message: t('Something went wrong. The server log has more under this ID.'), requestId } } };
  }
  return {
    status: known.status, unexpected: false,
    body: { error: { code: known.code, message: spoken(known.said), ...(known.path ? { path: known.path } : {}), ...(known.retryAfter === undefined ? {} : { retryAfter: known.retryAfter }) } },
  };
}
