import type { FastifyRequest } from 'fastify';
import { isLanguage } from '@sharetable/shared';
import type { Language } from '@sharetable/shared';

/** Only the app says one. Programs get English, so that what they read never changes. */
export function languageOf(request: Pick<FastifyRequest, 'headers'>): Language {
  const asked = request.headers['x-language'];
  return isLanguage(asked) ? asked : 'en';
}
