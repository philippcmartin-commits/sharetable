import { ENGLISH, speakAs } from '@sharetable/shared';
import de from '@sharetable/words/web/de';
import fr from '@sharetable/words/web/fr';
import { afterEach, expect, it } from 'vitest';
import { sinceText, whenText } from '../../src/parts/When.tsx';

afterEach(() => { speakAs(() => ENGLISH); });
const now = Date.parse('2026-12-25T12:00:00Z');
const MOMENTS = ['2026-12-25T11:59:30Z', '2026-12-25T11:59:00Z', '2026-12-25T09:00:00Z', '2026-12-24T09:00:00Z', '2026-12-22T09:00:00Z', '2026-12-12T09:00:00Z', 'never'];
const all = (): string[] => MOMENTS.map((moment) => sinceText(moment, now));

it('says since when something lasts, in English like every other moment', () => {
  expect(all()).toEqual(MOMENTS.map((moment) => whenText(moment, now)));
});
it('fits behind "seit" and "depuis"', () => {
  speakAs(() => ({ language: 'de', locale: 'de', words: de }));
  expect(all()).toEqual(['einem Moment', '1 Minute', '3 Stunden', 'gestern', '3 Tagen', 'dem 12. Dez.', '']);
  speakAs(() => ({ language: 'fr', locale: 'fr', words: fr }));
  expect(all()).toEqual(['un instant', '1 minute', '3 heures', 'hier', '3 jours', 'le 12 déc.', '']);
});
