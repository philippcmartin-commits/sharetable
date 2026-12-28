/** `whole`: only whole numbers. `time`: seconds, in steps that a clock has. */
export type StepKind = 'whole' | 'time' | 'any';
const CLOCK = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10_800, 21_600, 43_200, 86_400];
/** Sums above this would become infinite. */
const MOST = 1e300;

/** 1, 2 and 5 with zeros, from the first that is at least `least`. */
function* round(least: number): Generator<number> {
  for (let power = Math.floor(Math.log10(least)); ; power += 1) for (const digit of [1, 2, 5]) { const step = Number(`${digit}e${power}`); if (step >= least * 0.999) yield step; }
}
function* stepsOf(least: number, kind: StepKind): Generator<number> {
  if (kind === 'time') { yield* CLOCK.filter((step) => step >= least); for (const hours of round(Math.max(50, least / 3600))) yield hours * 3600; }
  else yield* round(kind === 'whole' ? Math.max(1, least) : least);
}
/** Values for the lines of an axis: round, evenly spaced, from at or below the lowest to at or above the highest, and never more than `most` (at least 3). */
export function axisSteps([low, high]: Range, most: number, kind: StepKind): number[] {
  const lines = Math.max(3, most);
  for (const step of stepsOf((high - low) / (lines - 1), kind)) {
    const [first, last] = [Math.floor(low / step + 1e-9), Math.ceil(high / step - 1e-9)];
    if (last - first < lines) return Array.from({ length: last - first + 1 }, (_, index) => Number(((first + index) * step).toPrecision(12)) || 0);
  }
  return [low, high];
}
type Range = readonly [number, number];
/**
 * What the axis has to reach. The length of a bar is its value, so with `fromZero` the axis has a zero.
 * A line shows how something changes: it only gets a zero if that leaves at least half of the height for the changes.
 */
export function rangeOf(values: readonly (number | null)[], fromZero: boolean, kind: StepKind): Range {
  let [low, high] = [Infinity, -Infinity];
  for (const value of values) if (value !== null) { low = Math.min(low, value); high = Math.max(high, value); }
  if (low > high) [low, high] = [0, 0];
  if (fromZero || low === high || (low >= 0 && low <= high / 2)) low = Math.min(0, low);
  if (fromZero || low === high || (high <= 0 && high >= low / 2)) high = Math.max(0, high);
  if (low === high) high = kind === 'time' ? 3600 : 1;
  return [Math.max(-MOST, low), Math.min(MOST, high)];
}
export type Scale = (value: number) => number;
/** From values to pixels. Nothing gets out of the picture. */
export function scaleOf([low, high]: Range, from: number, to: number): Scale {
  return (value) => from + ((Math.min(high, Math.max(low, value)) - low) / (high - low)) * (to - from);
}
