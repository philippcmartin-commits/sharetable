import fastify from 'fastify';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { AppError, ENGLISH, phrase, phraseCount, t, spoken } from '@sharetable/shared';
import { errorAnswer } from '../../src/http/errors.ts';
import { languageOf } from '../../src/http/language.ts';
import { inLanguage } from '../../src/language/inLanguage.ts';

const GONE = 'This token is not valid';
/** The language has to survive waiting, a body that arrives in pieces, and many requests at the same time. */
const app = fastify();
beforeAll(async () => {
  app.post('/said', async (request) => inLanguage(languageOf(request), async () => {
    const first = t(GONE);
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    await Promise.all([Promise.resolve(), new Promise((resolve) => { setImmediate(resolve); })]);
    return [first, t(GONE)];
  }));
  await app.ready();
});
afterAll(async () => { await app.close(); });
const said = async (headers: Record<string, string>): Promise<string[]> => (await app.inject({ method: 'POST', url: '/said', headers, payload: { a: 1 } })).json() as string[];
const [GERMAN, FRENCH] = ['Dieses Token ist nicht gültig', 'Ce jeton n’est pas valide'];

it('speaks the language that the app asks for, also with many requests at once', async () => {
  const asked = Array.from({ length: 30 }, (_, index) => ([['de', GERMAN], ['fr', FRENCH], ['en', GONE]] as const)[index % 3]!);
  const answers = await Promise.all(asked.map(([language]) => said({ 'x-language': language })));
  expect(answers).toEqual(asked.map(([, text]) => [text, text]));
});
it('is English for programs, whatever a browser would send, and for what runs by itself', async () => {
  for (const headers of [{}, { 'accept-language': 'de' }, { 'x-language': 'nl' }, { 'x-language': 'toString' }, { 'x-language': '__proto__' }]) expect(await said(headers as Record<string, string>)).toEqual([GONE, GONE]);
  expect(t(GONE)).toBe(GONE);
});
it('an error is told in the language of whoever gets it, and stays English for the log', () => {
  const error = inLanguage('de', () => new AppError('notSignedIn', GONE));
  expect(error.message).toBe(GONE);
  const answer = (language: 'en' | 'de' | 'fr') => inLanguage(language, () => errorAnswer(error, 'req').body.error);
  expect([answer('en').message, answer('de').message, answer('fr').message]).toEqual([GONE, GERMAN, FRENCH]);
  expect(answer('de').code).toBe('notSignedIn');
  expect(new AppError('tooLarge', phrase('At most {max} files', { max: 1200 })).message).toBe('At most 1,200 files');
  expect(spoken(phraseCount(1, '{count} file', '{count} files'), ENGLISH)).toBe('1 file');
});
