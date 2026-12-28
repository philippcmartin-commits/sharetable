/** The digits that count, and where the point stands. The same for "0012.50" and "12.5". */
function digitsIn(text: string): string {
  const [, sign = '', before = '', after = '', exponent = '0'] = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(text) ?? [];
  const all = `${before}${after}`.replace(/^0+/, '');
  const digits = all.replace(/0+$/, '');
  return digits === '' ? '0' : `${sign}${digits}e${Number(exponent) - after.length + all.length - digits.length}`;
}
/** Baserow writes numbers as texts with up to 50 digits. A number here keeps about 17 of them. */
export const losesDigits = (text: string, number: number): boolean => digitsIn(text) !== digitsIn(String(number));
