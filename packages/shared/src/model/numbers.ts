/** Like `toFixed`, but rounds the number people see: 1.005 with two digits is 1.01, though the computer's 1.005 is a little less. */
export function fixed(value: number, digits: number): string {
  const text = String(Math.abs(value));
  // Very large and very small ones have no digits to round here.
  if (text.includes('e')) return value.toFixed(digits);
  const rounded = Number(`${Math.round(Number(`${text}e${digits}`))}e-${digits}`).toFixed(digits);
  return value < 0 ? `-${rounded}` : rounded;
}
/** A share as percent. 0.07 * 100 is 7.000000000000001 for a computer; moving the point is exact. */
export const percentOf = (value: number): number => (String(value).includes('e') ? value * 100 : Number(`${value}e2`));
