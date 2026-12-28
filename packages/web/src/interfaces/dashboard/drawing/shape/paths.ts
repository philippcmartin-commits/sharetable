import type { Bar } from './bars.ts';

export interface Point { x: number; y: number }
const ROUND = 4;
const short = (value: number): number => Math.round(value * 100) / 100;
const at = ({ x, y }: Point): string => `${short(x)} ${short(y)}`;

/** Square where it begins and round where it ends, so the eye goes to the value. */
export function barPath({ from, to, at: side, thick, isEnd }: Bar, isLying: boolean): string {
  const spot = (along: number, across: number): string => at(isLying ? { x: along, y: across } : { x: across, y: along });
  const round = isEnd ? Math.min(ROUND, Math.abs(to - from), thick / 2) : 0;
  const before = to - Math.sign(to - from) * round;
  const other = side + thick;
  if (round === 0) return `M${spot(from, side)}L${spot(to, side)}L${spot(to, other)}L${spot(from, other)}Z`;
  return `M${spot(from, side)}L${spot(before, side)}Q${spot(to, side)} ${spot(to, side + round)}L${spot(to, other - round)}Q${spot(to, other)} ${spot(before, other)}L${spot(from, other)}Z`;
}
/** The pieces of a line between its gaps, as places in `points`. */
function pieces(points: readonly (Point | null)[]): number[][] {
  const all: number[][] = [[]];
  points.forEach((point, index) => { if (point) all.at(-1)?.push(index); else if (all.at(-1)?.length) all.push([]); });
  return all.filter((piece) => piece.length > 0);
}
const through = (points: readonly (Point | null)[], piece: readonly number[]): string => piece.map((index) => points[index]).filter((point) => !!point).map(at).join('L');
/** Where there is no value, the line has a gap. */
export const linePath = (points: readonly (Point | null)[]): string => pieces(points).filter((piece) => piece.length > 1).map((piece) => `M${through(points, piece)}`).join('');
/** Between a line and the one below it, which has a point wherever the upper one has. */
export function areaPath(points: readonly (Point | null)[], below: readonly Point[]): string {
  return pieces(points).filter((piece) => piece.length > 1).map((piece) => `M${through(points, piece)}L${through(below, piece.toReversed())}Z`).join('');
}
/** Values without a neighbour. No line goes there, so they need a dot. */
export const alone = (points: readonly (Point | null)[]): Point[] => points.filter((point, index) => !points[index - 1] && !points[index + 1]).filter((point) => !!point);
