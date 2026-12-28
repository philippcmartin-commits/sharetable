import { locale, moneyIn, shareIn, signsIn, wordsPlace } from '@sharetable/shared';

/** Whose signs numbers and dates in words have: "9,180.50" for whoever reads English, wherever they are, and "9.180,50" in German. */
export const inWords = (): string => wordsPlace(locale());
export const decimalSign = (): ',' | '.' => (signsIn(locale()).decimal === ',' ? ',' : '.');
/** "€9,180.50" and "9.180,50 €" */
export const withSymbol = (number: string, symbol: string): string => moneyIn(locale(), number, symbol);
/** "25%" and "25 %" */
export const withPercent = (number: string): string => shareIn(locale(), number);

/** All digits of a number, to be changed and read again. */
export const digitsOf = (value: number): string => String(value).replace('.', decimalSign());
