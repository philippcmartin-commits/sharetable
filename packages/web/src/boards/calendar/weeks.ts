import type { Day } from '../dates/days.ts';

/** Anything that lasts from one day to another. In the order of `inOrder`. */
interface Lasting { id: string; span: { first: Day; last: Day } }
/** `from` and `to`: columns 0 to 6. `lane`: its row below the number of the day. */
interface Placed<T> { item: T; lane: number; from: number; to: number; isFromBefore: boolean; isGoingOn: boolean }
export interface Week<T> {
  first: Day; bars: Placed<T>[]; /** Rows used, also by those that don't fit. */ lanes: number;
  /** How many records each day has that don't fit. */ hidden: number[]; /** All of each day. */ counts: number[];
}

const EVERY_DAY = 0b1111111;
/**
 * Puts the records of a week into rows, so that none lies over another. `rows`: how many fit. If they aren't enough, the last one is kept for
 * "3 more". `front`: a record that has to be seen, because someone is moving it.
 */
export function layWeek<T extends Lasting>(items: readonly T[], first: Day, rows = Infinity, front: string | null = null): Week<T> {
  const inside = items.filter(({ span }) => span.first <= first + 6 && span.last >= first);
  const moved = inside.find(({ id }) => id === front);
  /** For each lane the days that are taken, as bits. */ const lanes: number[] = [];
  /** All before this one are full. */ let open = 0;
  const bars = (moved ? [moved, ...inside.filter((item) => item !== moved)] : inside).map((item): Placed<T> => {
    const [from, to] = [Math.max(0, item.span.first - first), Math.min(6, item.span.last - first)];
    const days = (2 ** (to + 1) - 1) ^ (2 ** from - 1);
    while (lanes[open] === EVERY_DAY) open += 1;
    let lane = open;
    while (((lanes[lane] ?? 0) & days) !== 0) lane += 1;
    lanes[lane] = (lanes[lane] ?? 0) | days;
    return { item, lane, from, to, isFromBefore: item.span.first < first, isGoingOn: item.span.last > first + 6 };
  });
  const most = lanes.length > rows ? Math.max(0, rows - 1) : lanes.length;
  const perDay = (all: readonly Placed<T>[]): number[] => [0, 1, 2, 3, 4, 5, 6].map((day) => all.filter(({ from, to }) => from <= day && to >= day).length);
  return { first, bars: bars.filter(({ lane }) => lane < most), lanes: lanes.length, hidden: perDay(bars.filter(({ lane }) => lane >= most)), counts: perDay(bars) };
}
