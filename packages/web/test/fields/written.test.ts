import { ENGLISH, cellText, finderFor, lookOf as shownAs, speakAs, writerOf } from '@sharetable/shared';
import type { CellContext, Field } from '@sharetable/shared';
import { afterEach, expect, it } from 'vitest';
import { textOf } from '../../src/fields/format.ts';
import { lookOf } from '../../src/fields/look.ts';
import { placeOf } from '../../src/table/listRequest.ts';

const field = (type: string, options: object = {}): Field => ({ id: 'fldA', tableId: 'tblA', name: type, description: '', type, options }) as unknown as Field;
const result = (type: string, format: object | null = null) => field('formula', { formula: '1', result: type, timeZone: 'Asia/Tokyo', format });
const context = { timeZone: 'Europe/Berlin', field: () => undefined } as unknown as CellContext;
const NUMBERS = [0, 7, -12.345, 1.005, 0.07, 1234.5, 2 / 3, 987_654.321, -0.001];
const DAYS = ['2026-12-05', '1999-01-31'];
const MOMENTS = ['2026-12-05T23:59:01.000Z', '2026-07-04T00:00:00.500Z'];
const all: [Field, readonly (string | number)[]][] = [
  ...[0, 2, 5].flatMap((precision) => [field('number', { precision }), field('percent', { precision }), field('currency', { precision, symbol: 'CHF ' })]).map((one) => [one, NUMBERS] as [Field, number[]]),
  [result('number'), NUMBERS], [result('number', { type: 'currency', options: { symbol: '€', precision: 2 } }), NUMBERS], [field('count'), [0, 1234]], [field('autonumber'), [1, 12_345]], [field('rating', { max: 5 }), [3]],
  [field('duration', { format: 'h:mm' }), [5400, 360_000]],
  ...['iso', 'us', 'european', 'friendly', 'local'].map((format) => [field('date', { format }), DAYS] as [Field, string[]]),
  ...['iso', 'us', 'european', 'friendly', 'local'].flatMap((format) => [true, false].map((hour12) => [field('dateTime', { format, hour12, timeZone: 'America/New_York' }), MOMENTS] as [Field, string[]])),
  [result('date'), DAYS], [result('dateTime'), MOMENTS], [field('createdTime', { withTime: true }), MOMENTS], [field('modifiedTime', { withTime: false }), MOMENTS],
];
afterEach(() => { speakAs(() => ENGLISH); });

it.each(['en-GB', 'en-US', 'de', 'de-AT', 'fr', 'fr-CH'])('what the grid shows is what the server looks for: %s', (place) => {
  speakAs(() => ({ language: place.slice(0, 2) as 'en', locale: place, words: {} }));
  for (const [one, values] of all) {
    for (const value of values) {
      const text = textOf(value, lookOf(one as never, { timeZone: 'Europe/Berlin', tables: [] }));
      const shown = shownAs(one, context);
      expect(shown && writerOf(shown, place, context)?.write(value) || cellText(one, value, context), `${one.type} ${JSON.stringify(one.options)}`).toBe(text);
      expect(finderFor(one, text.toLowerCase(), place, context)?.(value), `${one.type}: ${text}`).toBe(true);
    }
  }
});
it('the server gets the language and the country, and nothing else that a browser says', () => {
  expect(['de', 'en-GB', 'zh-Hant-TW', 'de-DE-u-co-phonebk', 'es-419'].map(placeOf)).toEqual(['de', 'en-GB', 'zh-Hant-TW', 'de-DE', 'es-419']);
});
