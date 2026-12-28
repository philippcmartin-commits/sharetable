import { t } from '@sharetable/shared';
type Sign = ',' | '.';
interface NumberMeaning { decimal: Sign; /** The size of the number, in words that no comma or point can blur. */ title: string; text: string }

/** Both numbers that a value like "52.520" can be: a bit more than 52, or more than 52 thousand. First the one with decimals. */
export function numberMeanings(value: string): NumberMeaning[] {
  const [, whole = '0', sign = '.', rest = '000'] = /(\d+)([.,])(\d{3})/.exec(value) ?? [];
  const isMinus = value.includes('-');
  const small = (number: number | string): string => (isMinus ? t('minus {number}', { number }) : String(number));
  const exact = rest === '000';
  const [here, there] = [sign === ',' ? ',' : '.', sign === ',' ? '.' : ','] as const;
  return [
    { decimal: here, title: exact ? t('Exactly {number}', { number: small(whole) }) : t('Between {from} and {to}', { from: small(whole), to: small(Number(whole) + 1) }),
      text: sign === ',' ? t('Decimals stand after the comma') : t('Decimals stand after the point') },
    { decimal: there, title: thousands(whole, exact ? null : Number(rest), isMinus),
      text: sign === ',' ? t('The comma only makes thousands easier to read') : t('The point only makes thousands easier to read') },
  ];
}
function thousands(whole: string, rest: number | null, isMinus: boolean): string {
  if (rest === null) return isMinus ? t('Minus {whole} thousand', { whole }) : t('{whole} thousand', { whole });
  return isMinus ? t('Minus {whole} thousand and {rest}', { whole, rest }) : t('{whole} thousand and {rest}', { whole, rest });
}
