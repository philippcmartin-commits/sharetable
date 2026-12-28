/** `whole`: all its digits if it has none after the point, because a number of the computer keeps only about 17. */
interface NumberText { value: number; decimals: number; whole: bigint | null }

/** null: this is no number. */
export function numberIn(text: string): NumberText | null {
  const found = /^(-?)(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/i.exec(text);
  const value = Number(text);
  if (!found || !Number.isFinite(value)) return null;
  const [, sign = '', before = '', after = '', exponent = '0'] = found;
  const significant = after.replace(/0+$/, '');
  const missing = Number(exponent) - significant.length;
  return { value, decimals: Math.max(0, after.length - Number(exponent)), whole: value === 0 ? 0n : missing >= 0 ? BigInt(`${sign}${before}${significant}${'0'.repeat(missing)}`) : null };
}

/**
 * The same up to the last digit that a computer can tell apart. Rounded: the shorter one has digits after the point, or the field shows so few of them, and there they agree.
 * Two whole numbers are never the same by rounding, and neither is a whole one beside one that isn't, unless the field explains it.
 */
export function numbersAlike(one: NumberText, other: NumberText, digits: number | undefined): 'same' | 'rounded' | 'different' {
  if (one.whole !== null && other.whole !== null) return one.whole === other.whole ? 'same' : 'different';
  const [apart, size] = [Math.abs(one.value - other.value), Math.max(Math.abs(one.value), Math.abs(other.value))];
  // Sums collect a little noise. In a large number a millionth of a millionth would already be more than that.
  if (apart <= Math.min(size * 1e-12, Math.max(1e-6, size * Number.EPSILON * 8))) return 'same';
  const shorter = Math.min(one.decimals, other.decimals);
  if (shorter === 0 && digits === undefined) return 'different';
  // Half a step of the last digit, because programs round a five up or down.
  return apart <= 0.5 * 10 ** -Math.max(shorter, digits ?? 0) * (1 + 1e-9) ? 'rounded' : 'different';
}
