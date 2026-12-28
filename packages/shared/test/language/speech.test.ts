import { afterEach, describe, expect, it } from 'vitest';
import { ENGLISH, languageAmong, list, localeFor, phrase, phraseCount, speakAs, t, tCount, spoken } from '../../src/index.ts';
import type { Speech } from '../../src/index.ts';

const GERMAN: Speech = { language: 'de', locale: 'de', words: {
  'Save changes': 'Änderungen speichern', 'Open|state': 'Offen', Open: 'Öffnen', 'Hello {name}, you have {count} records': 'Hallo {name}, du hast {count} Datensätze',
  '{count} records': { one: '{count} Datensatz', other: '{count} Datensätze' }, 'The view {name} is gone. {next}': '{next} Die Ansicht {name} ist weg.', 'Load it again.': 'Lade sie neu.',
} };
const FRENCH: Speech = { language: 'fr', locale: 'fr', words: { '{count} records': { one: '{count} enregistrement', other: '{count} enregistrements' } } };
const inGerman = (): void => { speakAs(() => GERMAN); };
afterEach(() => { speakAs(() => ENGLISH); });

describe('a text', () => {
  it('stands for itself in English, and in another language is looked up', () => {
    expect([t('Save changes'), t('Open|state')]).toEqual(['Save changes', 'Open']);
    inGerman();
    expect([t('Save changes'), t('Open|state'), t('Open')]).toEqual(['Änderungen speichern', 'Offen', 'Öffnen']);
  });
  it('is English where nobody has translated it, never a key', () => {
    inGerman();
    expect([t('Not there yet'), t('Not there|yet'), t('toString'), tCount(2, '{count} thing', '{count} things')]).toEqual(['Not there yet', 'Not there', 'toString', '2 things']);
  });
  it('takes values as they are, and numbers as people write them', () => {
    inGerman();
    expect(t('Hello {name}, you have {count} records', { name: 'Open {count}', count: 12_345 })).toBe('Hallo Open {count}, du hast 12.345 Datensätze');
  });
  it('leaves braces alone that are no place for a value', () => { expect(t('Write {Name} or {toString}', { other: 1 })).toBe('Write {Name} or {toString}'); });
  it('has a form for one and for many, by the rules of the language', () => {
    const records = (count: number): string => tCount(count, '{count} record', '{count} records');
    expect([0, 1, 2].map(records)).toEqual(['0 records', '1 record', '2 records']);
    inGerman();
    expect([0, 1, 2].map(records)).toEqual(['0 Datensätze', '1 Datensatz', '2 Datensätze']);
    speakAs(() => FRENCH);
    expect([0, 1, 2, 1_000_000].map(records)).toEqual(['0 enregistrement', '1 enregistrement', '2 enregistrements', '1\u202F000\u202F000 enregistrements']);
  });
});
it('a text can be kept without a language, also inside another one', () => {
  const kept = JSON.parse(JSON.stringify(phrase('The view {name} is gone. {next}', { name: 'Open', next: phrase('Load it again.', {}) }))) as ReturnType<typeof phrase>;
  expect([spoken(kept, ENGLISH), spoken(kept, GERMAN), spoken(phraseCount(1, '{count} record', '{count} records'), GERMAN)]).toEqual(['The view Open is gone. Load it again.', 'Lade sie neu. Die Ansicht Open ist weg.', '1 Datensatz']);
});
it('finds the language of a browser, and the way its country writes', () => {
  expect([languageAmong(['nl-NL', 'de-AT', 'en']), languageAmong(['FR']), languageAmong(['nl', 'toString']), languageAmong([])]).toEqual(['de', 'fr', null, null]);
  expect([localeFor('de', ['en-US', 'de-CH']), localeFor('en', ['de-DE']), localeFor('en', ['en-US']), localeFor('fr')]).toEqual(['de-CH', 'en-GB', 'en-US', 'fr']);
  speakAs(() => GERMAN);
  expect(list(['a', 'b', 'c'])).toBe('a, b und c');
});
