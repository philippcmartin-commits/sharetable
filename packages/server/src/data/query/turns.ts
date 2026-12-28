import { AppError } from '@sharetable/shared';
import type { Actor } from '@sharetable/shared';

/** Longest time in a row, so that other requests don't wait for a big query. */
const SLICE_MS = 12;
/** Computing time of one question, without its breaks. 50,000 records with filters and sorts take one or two seconds. */
const QUESTION_MS = 20_000;

/** Everything that waits for its next turn, by whoever it is for. The whole server has only this one line. */
const waiting = new Map<string, (() => void)[]>();
/** One at a time, and then everybody else on the server. Who asks a hundred things at once gets as many turns as who asks one. */
function goOn(): void {
  const [first] = waiting;
  if (!first) return;
  const [who, line] = first;
  waiting.delete(who);
  const next = line.shift();
  // To the end of the line.
  if (line.length > 0) waiting.set(who, line);
  if (waiting.size > 0) setImmediate(goOn);
  next?.();
}

/** Splits long work: ask `due` now and then, and if it says so, wait for `next`. */
export class Turns {
  readonly #who: string;
  readonly #mostMs: number;
  #spentMs = 0;
  #since = performance.now();
  /** Behind those who wait already. */
  #until = waiting.size > 0 ? 0 : this.#since + SLICE_MS;
  /** `mostMs`: computing time after which `next` refuses to go on. */
  constructor({ who = 'the server', mostMs = Infinity }: { who?: string; mostMs?: number } = {}) { this.#who = who; this.#mostMs = mostMs; } // no text

  due(): boolean { return performance.now() >= this.#until; }
  async next(): Promise<void> {
    this.#spentMs += performance.now() - this.#since;
    if (this.#spentMs > this.#mostMs) throw new AppError('tooLarge', 'This takes too long to work out. Use fewer or simpler filters, sorts, groups or formulas.');
    await new Promise<void>((resolve) => {
      if (waiting.size === 0) setImmediate(goOn);
      const line = waiting.get(this.#who);
      if (line) line.push(resolve); else waiting.set(this.#who, [resolve]);
    });
    this.#since = performance.now();
    this.#until = this.#since + SLICE_MS;
  }
}
/** For an answer that somebody waits for. All that a person asks shares their turns, in the app, over the API and with an AI, and so do all who use the same link. */
export function questionTurns(actor: Actor): Turns {
  const who = 'userId' in actor ? actor.userId : actor.kind === 'formLink' ? actor.formLinkId : actor.kind === 'viewLink' ? actor.viewLinkId : actor.kind;
  return new Turns({ who, mostMs: QUESTION_MS });
}

/** For whoever shares the time of others, such as several automations at once. */
export type Breaks = Pick<Turns, 'due' | 'next'>;

const RUN = 2000;
/** Stable, like Array.sort, but with breaks. */
export async function sortInTurns<T>(items: readonly T[], compare: (a: T, b: T) => number, turns: Breaks): Promise<T[]> {
  let runs: T[][] = [];
  for (let at = 0; at < items.length; at += RUN) {
    runs.push(items.slice(at, at + RUN).sort(compare));
    if (turns.due()) await turns.next();
  }
  while (runs.length > 1) {
    const longer: T[][] = [];
    for (let at = 0; at < runs.length; at += 2) longer.push(await merged(runs[at] ?? [], runs[at + 1] ?? [], compare, turns));
    runs = longer;
  }
  return runs[0] ?? [];
}
async function merged<T>(first: readonly T[], second: readonly T[], compare: (a: T, b: T) => number, turns: Breaks): Promise<T[]> {
  const result: T[] = [];
  let [i, j] = [0, 0];
  while (i < first.length && j < second.length) {
    const [a, b] = [first[i] as T, second[j] as T];
    if (compare(a, b) <= 0) { result.push(a); i += 1; } else { result.push(b); j += 1; }
    if (result.length % 512 === 0 && turns.due()) await turns.next();
  }
  for (; i < first.length; i += 1) result.push(first[i] as T);
  for (; j < second.length; j += 1) result.push(second[j] as T);
  return result;
}
