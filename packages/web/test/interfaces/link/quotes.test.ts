import { afterEach, expect, it } from 'vitest';
import { ENGLISH, speakAs } from '@sharetable/shared';
import { pagesText } from '../../../src/interfaces/share/links/linkWords.ts';

afterEach(() => { speakAs(() => ENGLISH); });
it('puts the names of pages in the quotes of the language', () => {
  expect(pagesText({ pages: ['Jobs'] })).toBe('On "Jobs"');
  speakAs(() => ({ language: 'de', locale: 'de-DE', words: { 'On {pages}': 'Auf {pages}', '"{name}"': '„{name}“' } }));
  expect(pagesText({ pages: ['Jobs', 'Clients'] })).toBe('Auf „Jobs“ und „Clients“');
});
