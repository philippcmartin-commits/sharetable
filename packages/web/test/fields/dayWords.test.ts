import { ENGLISH, cellText, speakAs } from '@toastable/shared';
import type { CellContext, Field, Language } from '@toastable/shared';
import de from '@toastable/words/web/de';
import fr from '@toastable/words/web/fr';
import { afterEach, describe, expect, it } from 'vitest';
import { exampleOf } from '../../src/fields/editors/DateEditor.tsx';
import { readDate } from '../../src/fields/readDate.ts';
import { textOf } from '../../src/fields/format.ts';
import { parseDay } from '../../src/fields/parse.ts';

const today = Temporal.PlainDate.from('2026-12-25');
const speak = (language: Exclude<Language, 'en'>): void => { speakAs(() => ({ language, locale: language, words: { de, fr }[language] })); };
afterEach(() => { speakAs(() => ENGLISH); });

describe('a typed date in another language', () => {
  it.each([
    ['de', 'heute', '2026-12-25'], ['de', ' Morgen ', '2026-12-26'], ['de', 'gestern', '2026-12-24'],
    ['fr', 'aujourd’hui', '2026-12-25'], ['fr', "Aujourd'hui", '2026-12-25'], ['fr', 'demain', '2026-12-26'], ['fr', 'hier', '2026-12-24'],
  ] as const)('%s: %s', (language, text, day) => { speak(language); expect(parseDay(text, 'iso', today)).toBe(day); });
  it('understands the English words too, and no third language', () => {
    speak('de');
    expect(['today', 'Tomorrow', 'yesterday', 'demain'].map((text) => parseDay(text, 'iso', today))).toEqual(['2026-12-25', '2026-12-26', '2026-12-24', null]);
    speakAs(() => ENGLISH);
    expect(parseDay('heute', 'iso', today)).toBeNull();
  });
});

describe('the example in an empty date field', () => {
  const FORMATS = ['iso', 'us', 'european', 'friendly', 'local'] as const;
  const examples = (): string[] => FORMATS.map((format) => exampleOf({ as: 'date', format }));
  it('looks like the field, and typing it gives that day', () => {
    expect(examples()).toEqual(['2026-12-31', '12/31/2026', '31/12/2026', 'December 31, 2026', '31 Dec 2026']);
    speak('de');
    expect(examples().slice(3)).toEqual(['31. Dezember 2026', '31.12.2026']);
    for (const language of ['de', 'fr'] as const) { speak(language); expect(FORMATS.map((format, index) => parseDay(examples()[index] ?? '', format, today))).toEqual(FORMATS.map(() => '2026-12-31')); }
    const time = { as: 'dateTime', format: 'local', timeZone: 'Europe/Berlin' } as const;
    speak('de');
    expect([exampleOf({ ...time, hour12: false }), exampleOf({ ...time, hour12: true })]).toEqual(['31.12.2026 14:30', '31.12.2026 2:30pm']);
    expect(readDate('31.12.2026 2:30pm', { ...time, hour12: true }, null)).toEqual({ value: '2026-12-31T13:30:00.000Z' });
  });
});

describe('a date in words', () => {
  const YEAR = Array.from({ length: 12 }, (_, month) => `2026-${String(month + 1).padStart(2, '0')}-01`);
  const at = { as: 'dateTime', format: 'friendly', hour12: false, timeZone: 'Europe/Berlin' } as const;
  it('has the months of whoever looks', () => {
    const shown = (): string[] => [textOf('2026-03-05', { as: 'date', format: 'friendly' }), textOf('2026-12-31T23:30:00.000Z', at)];
    expect(shown()).toEqual(['March 5, 2026', 'January 1, 2027 00:30']);
    speak('de');
    expect(shown()).toEqual(['5. März 2026', '1. Januar 2027 00:30']);
    speak('fr');
    expect(shown()).toEqual(['5 mars 2026', '1 janvier 2027 00:30']);
  });
  it.each(['de', 'fr'] as const)('can be read again as it is shown and as it is shown in English: %s', (language) => {
    const english = YEAR.map((day) => textOf(day, { as: 'date', format: 'friendly' }));
    speak(language);
    for (const format of ['friendly', 'local'] as const) {
      expect(YEAR.map((day) => readDate(textOf(day, { as: 'date', format }), { as: 'date', format }, null))).toEqual(YEAR.map((value) => ({ value })));
    }
    expect(english.map((text) => parseDay(text, 'friendly', today))).toEqual(YEAR);
    expect(readDate(textOf('2026-12-31T23:30:00.000Z', at), at, null)).toEqual({ value: '2026-12-31T23:30:00.000Z' });
  });
  it('takes the beginning of a month, with or without its accent, if it fits only one', () => {
    speak('fr');
    expect(['3 févr. 2026', '3 fevrier', '1er août', '4 juil', '4 jui', '5/6'].map((text) => parseDay(text, 'friendly', today)))
      .toEqual(['2026-02-03', '2026-02-03', '2026-08-01', '2026-07-04', null, '2026-06-05']);
  });
  it('stays the same in every language where it is stored, searched, exported or given to a program', () => {
    const field = { type: 'date', options: { format: 'friendly' } } as Field;
    const context = { timeZone: 'UTC', field: () => null } as unknown as CellContext;
    speak('de');
    expect(cellText(field, '2026-03-05', context)).toBe('March 5, 2026');
  });
});
