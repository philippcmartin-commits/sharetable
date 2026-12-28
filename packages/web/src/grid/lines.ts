import type { ListGroup } from '@sharetable/shared';

/** What stands below each other in the grid. `place` counts the records of the list from 0, also those in closed groups. */
/** `row`: the number that screen readers get, with heads of groups counted. 1 is the row with the names of the fields. */
export type Line = { top: number; height: number; row: number } & (
  | { kind: 'record'; place: number } | { kind: 'group'; group: ListGroup; key: string; isClosed: boolean } | { kind: 'add' }
);
interface Stretch { top: number; height: number; row: number; kind: 'records'; start: number; count: number; /** Records shown above it. */ before: number }
type Part = Stretch | Extract<Line, { kind: 'group' | 'add' }>;
interface Heights { record: number; group: number }
/** A line that the keyboard can stand on. */
export type Stop = { place: number } | { key: string };

/** Where every line is, without a line of its own for each of 50,000 records. Never changes; a new list makes a new one. */
export class Lines {
  readonly height: number;
  /** Records that are not in a closed group. */ readonly shown: number;
  /** The same with the heads of the groups and the row with the names of the fields. */ readonly rows: number;
  readonly #parts: Part[] = [];
  readonly #stretches: Stretch[];
  readonly #heights: Heights;

  constructor({ count, groups, closed, heights, canAdd }: { count: number; groups: readonly ListGroup[] | null; closed: ReadonlySet<string>; heights: Heights; canAdd: boolean }) {
    this.#heights = heights;
    let top = 0;
    let before = 0;
    let row = 2;
    const addRecords = (start: number, many: number): void => {
      if (many === 0) return;
      const height = many * heights.record;
      this.#parts.push({ kind: 'records', top, height, row, start, count: many, before });
      top += height; before += many; row += many;
    };
    if (!groups?.length) addRecords(0, count);
    const path: string[] = [];
    let hidden = Infinity;
    for (const [index, group] of (groups ?? []).entries()) {
      path.length = group.level;
      path.push(JSON.stringify(group.value ?? null));
      if (group.level > hidden) continue;
      const key = path.join('\n');
      const isClosed = closed.has(key);
      hidden = isClosed ? group.level : Infinity;
      this.#parts.push({ kind: 'group', top, height: heights.group, row, group, key, isClosed });
      top += heights.group; row += 1;
      const isInnermost = (groups?.[index + 1]?.level ?? 0) <= group.level;
      if (!isClosed && isInnermost) addRecords(group.start, group.count);
    }
    if (canAdd) { this.#parts.push({ kind: 'add', top, height: heights.record, row }); top += heights.record; }
    this.height = top;
    this.rows = row - 1;
    this.shown = before;
    this.#stretches = this.#parts.filter((part) => part.kind === 'records');
  }

  /** All lines that are at least partly between two heights. */
  between(from: number, to: number): Line[] {
    const found: Line[] = [];
    for (let index = Math.max(0, lastBefore(this.#parts, (part) => part.top <= from)); index < this.#parts.length; index += 1) {
      const part = this.#parts[index];
      if (!part || part.top >= to) break;
      if (part.kind !== 'records') { found.push(part); continue; }
      const { record } = this.#heights;
      const first = Math.max(0, Math.floor((from - part.top) / record));
      const last = Math.min(part.count, Math.ceil((to - part.top) / record));
      for (let at = first; at < last; at += 1) found.push({ kind: 'record', place: part.start + at, top: part.top + at * record, height: record, row: part.row + at });
    }
    return found;
  }
  /** null: its group is closed, or there is no such line. */
  lineOf(stop: Stop): Exclude<Line, { kind: 'add' }> | null {
    if ('key' in stop) return this.#parts.find((part) => part.kind === 'group' && part.key === stop.key) as Extract<Line, { kind: 'group' }> | undefined ?? null;
    const stretch = this.#stretchOf(stop.place);
    const at = stretch ? stop.place - stretch.start : 0;
    return stretch && { kind: 'record', place: stop.place, top: stretch.top + at * this.#heights.record, height: this.#heights.record, row: stretch.row + at };
  }
  /** The line right above or below, record or head of a group. null: there is none. */
  beside(stop: Stop, by: 1 | -1): Stop | null {
    const part = 'key' in stop ? this.lineOf(stop) : this.#stretchOf(stop.place);
    if (!part) return null;
    if ('place' in stop && 'start' in part && this.#stretchOf(stop.place + by) === part) return { place: stop.place + by };
    const next = this.#parts[this.#parts.indexOf(part as Part) + by];
    if (!next || next.kind === 'add') return null;
    return next.kind === 'group' ? { key: next.key } : { place: by > 0 ? next.start : next.start + next.count - 1 };
  }
  /** The place so many shown records further, at most the first or last one. */
  step(place: number, by: number): number {
    if (this.shown === 0) return -1;
    const stretch = this.#stretchOf(place);
    // From inside of a closed group it goes on at the next record that is shown.
    const from = stretch ? stretch.before + place - stretch.start : (this.#stretches.find((one) => one.start > place)?.before ?? this.shown) - (by > 0 ? 1 : 0);
    const to = Math.min(this.shown - 1, Math.max(0, from + by));
    const target = this.#stretches[lastBefore(this.#stretches, (one) => one.before <= to)];
    return target ? target.start + to - target.before : -1;
  }
  /** All shown places between two, both included. */
  places(from: number, to: number): number[] {
    return this.#stretches.flatMap(({ start, count }) => {
      const [first, last] = [Math.max(from, start), Math.min(to, start + count - 1)];
      return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
    });
  }
  #stretchOf(place: number): Stretch | null {
    const found = this.#stretches[lastBefore(this.#stretches, (one) => one.start <= place)];
    return found && place < found.start + found.count ? found : null;
  }
}
/** Index of the last one for which it is still true. -1: for none. */
function lastBefore<T>(sorted: readonly T[], isBefore: (one: T) => boolean): number {
  let [low, high] = [0, sorted.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (isBefore(sorted[middle] as T)) low = middle + 1; else high = middle;
  }
  return low - 1;
}
