import { locale } from '@sharetable/shared';
/** Parts of a circle. Turns go from 0 to 1, clockwise from the top. */
interface Slice { from: number; to: number }
export interface Circle { x: number; y: number; outer: number; /** 0: a pie. */ inner: number }
const GAP = 2;
const short = (value: number): number => Math.round(value * 100) / 100;

/** Negative values have no place in a circle and count as nothing. */
export function slicesOf(values: readonly number[]): Slice[] {
  const parts = values.map((value) => Math.max(0, value));
  const largest = Math.max(1e-300, ...parts);
  // First divided, so that very large numbers don't become infinite together.
  const all = parts.reduce((sum, part) => sum + part / largest, 0);
  let turned = 0;
  return parts.map((part) => { const from = turned; turned += all === 0 ? 0 : part / largest / all; return { from, to: turned }; });
}
export function pointAt({ x, y }: Circle, turn: number, far: number): string {
  const angle = (turn - 0.25) * 2 * Math.PI;
  return `${short(x + far * Math.cos(angle))} ${short(y + far * Math.sin(angle))}`;
}
/** Empty for a slice without a size. */
export function slicePath(circle: Circle, { from, to }: Slice): string {
  const { outer, inner } = circle;
  if (to - from <= 0) return '';
  const isWhole = to - from > 0.9999;
  // Small slices keep most of what they have.
  const trim = (far: number): number => (isWhole || far === 0 ? 0 : Math.min(GAP / 2 / (2 * Math.PI * far), (to - from) * 0.2));
  const arc = (far: number, start: number, end: number): string => {
    // An arc that ends where it begins would be nothing, so a whole circle is drawn as two halves.
    const middle = (start + end) / 2;
    const sweep = end > start ? 1 : 0;
    return `${pointAt(circle, start, far)}A${far} ${far} 0 0 ${sweep} ${pointAt(circle, middle, far)}A${far} ${far} 0 0 ${sweep} ${pointAt(circle, end, far)}`;
  };
  const edge = arc(outer, from + trim(outer), to - trim(outer));
  if (inner > 0) return `M${edge}${isWhole ? 'ZM' : 'L'}${arc(inner, to - trim(inner), from + trim(inner))}Z`;
  return isWhole ? `M${edge}Z` : `M${edge}L${short(circle.x)} ${short(circle.y)}Z`;
}
/** Which slice is at this place. null: beside the circle or in its hole. */
export function sliceAt({ x, y, outer, inner }: Circle, slices: readonly Slice[], at: { x: number; y: number }): number | null {
  const far = Math.hypot(at.x - x, at.y - y);
  if (far > outer || far < inner) return null;
  const turn = (Math.atan2(at.y - y, at.x - x) / (2 * Math.PI) + 1.25) % 1;
  const found = slices.findIndex(({ from, to }) => turn >= from && turn < to);
  return found < 0 ? null : found;
}
/** "12%". What is there never becomes 0, and what isn't everything never 100. */
export function shareText(part: number, whole: number): string {
  if (whole <= 0) return '–';
  const share = part / whole;
  const { format } = new Intl.NumberFormat(locale(), { style: 'percent' });
  if (share > 0 && share < 0.01) return `<${format(0.01)}`;
  return share < 1 && share > 0.99 ? `>${format(0.99)}` : format(share);
}
