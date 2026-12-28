import { ENGLISH, cellText, speakAs } from '@sharetable/shared';
import type { CellContext, Field } from '@sharetable/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { editableNumber, readNumber } from '../../src/fields/editors/NumberEditor.tsx';
import { textOf } from '../../src/fields/format.ts';
import type { Look } from '../../src/fields/look.ts';
import { decimalSign } from '../../src/fields/numerals.ts';
import { parseNumber, parsePercent } from '../../src/fields/parse.ts';
import { readText, writingsIn } from '../../src/grid/pasteValues.ts';
import type { Column } from '../../src/grid/columns.ts';

const speak = (locale: string): void => { speakAs(() => ({ language: locale.startsWith('fr') ? 'fr' : 'de', locale, words: {} })); };
afterEach(() => { speakAs(() => ENGLISH); });
const number: Look = { as: 'number', precision: null };
const euros: Look = { as: 'currency', precision: 2, symbol: '€' };
const share: Look = { as: 'percent', precision: 1 };
const plain = (text: string): string => text.replace(/[\u00a0\u202f]/g, '_');
const shown = (): string[] => [textOf(1234.5, number), textOf(9180.5, euros), textOf(-5, euros), textOf(0.256, share), textOf(-0.001, { as: 'currency', precision: 0, symbol: '€' })].map(plain);

describe('numbers in cells', () => {
  it('are written as whoever looks writes them', () => {
    expect(shown()).toEqual(['1,234.5', '€9,180.50', '-€5.00', '25.6%', '€0']);
    speak('de');
    expect(shown()).toEqual(['1.234,5', '9.180,50_€', '-5,00_€', '25,6_%', '0_€']);
    speak('fr');
    expect(shown()).toEqual(['1_234,5', '9_180,50_€', '-5,00_€', '25,6_%', '0_€']);
    speak('de-CH');
    expect([shown()[0]?.replace('’', '\''), decimalSign()]).toEqual(['1\'234.5', '.']);
  });
  it('are read as they are shown: one sign and three digits after it are a thousand in one language and a bit in the other', () => {
    expect(['1.234', '1,234', '1,5', '1.5', '0.234', '12.345,6'].map(parseNumber)).toEqual([1.234, 1234, 1.5, 1.5, 0.234, 12345.6]);
    speak('de');
    expect(['1.234', '1,234', '1,5', '1.5', '0.234', '12.345,6', '12,345.6'].map(parseNumber)).toEqual([1234, 1.234, 1.5, 1.5, 0.234, 12345.6, 12345.6]);
    expect(parsePercent('1.250 %')).toBe(12.5);
  });
  it.each(['en', 'de', 'fr', 'de-CH', 'fr-CH'])('come back the same after opening and closing a cell, and after copying what is shown: %s', (locale) => {
    if (locale !== 'en') speak(locale);
    for (const value of [0, 1.234, 1234, -1234.567, 0.001, 1_000_000, 123_456.789]) {
      for (const look of [number, euros, share]) expect(readNumber(editableNumber(value, look), look), `${value} ${look.as}`).toEqual({ value });
      expect(readNumber(editableNumber(0.1 + 0.2, number), number)).toEqual({ value: 0.1 + 0.2 });
      expect(parseNumber(textOf(value, { ...euros, precision: 3 })), `${value} shown`).toBe(Number(value.toFixed(3)));
    }
  });
  it('that are pasted follow their column, and the reader where that tells nothing', () => {
    const paste = (texts: string[], type: 'currency' | 'percent', look: Look): unknown[] => {
      const writing = writingsIn(texts.map((text) => [text]))(0);
      return texts.map((text) => readText(text, { field: { type } } as unknown as Column, look, writing));
    };
    expect([paste(['1.234'], 'currency', euros), paste(['1,234.50', '1,234'], 'currency', euros), paste(['1.234 %'], 'percent', share)]).toEqual([[1.234], [1234.5, 1234], [0.01234]]);
    speak('de');
    expect([paste(['1.234'], 'currency', euros), paste(['1,234.50', '1,234'], 'currency', euros), paste(['1.234 %'], 'percent', share), paste(['1,234 %'], 'percent', share)]).toEqual([[1234], [1234.5, 1234], [12.34], [0.01234]]);
    expect(paste([textOf(9180.5, euros)], 'currency', euros)).toEqual([9180.5]);
  });
  it('are the same for everybody where programs read them', () => {
    const field = { id: 'fldA', type: 'currency', name: 'Price', options: { precision: 2, symbol: '€' } } as unknown as Field;
    const text = (): string => cellText(field, 9180.5, {} as CellContext);
    const english = text();
    speak('de');
    expect(text()).toBe(english);
  });
});
