import { host } from './host.ts';
import { entriesOf } from './world/kinds.ts';
import { world } from './world/world.ts';

interface Timer { id: number; due: number; every: number | null; run: unknown; given: unknown[] }
/** The process keeps only one timer, for the first of these. In order of time. */
const timers: Timer[] = [];
const known = new Map<number, Timer>();
let last = 0;
const now = (): number => Date.now();

function insert(timer: Timer): void {
  let [from, to] = [0, timers.length];
  while (from < to) { const middle = (from + to) >> 1; if ((timers[middle] as Timer).due <= timer.due) from = middle + 1; else to = middle; }
  timers.splice(from, 0, timer);
  if (from === 0) host.wake(Math.max(0, timer.due - now()));
}
function start(name: string, run: unknown, ms: unknown, repeats: boolean, given: unknown[]): number {
  if (typeof run !== 'function') throw new TypeError(`${name} needs a function`);
  last += 1;
  const wait = Math.max(1, Number(ms) || 0);
  const timer: Timer = { id: last, due: now() + wait, every: repeats ? wait : null, run, given: entriesOf(given) };
  known.set(timer.id, timer);
  insert(timer);
  return timer.id;
}
export function setTimeout(run: unknown, ms?: unknown, ...given: unknown[]): number { return start('setTimeout', run, ms, false, given); }
export function setInterval(run: unknown, ms?: unknown, ...given: unknown[]): number { return start('setInterval', run, ms, true, given); }
export function clearTimeout(id?: unknown): void {
  const timer = known.get(id as number);
  if (!timer) return;
  known.delete(timer.id);
  const at = timers.indexOf(timer);
  if (at >= 0) timers.splice(at, 1);
}

/** Runs one timer at most, so that what it set off with promises is over before the next one. */
export function tick(): void {
  const first = timers[0];
  if (!first) return;
  const wait = first.due - now();
  if (wait > 0) { host.wake(wait); return; }
  timers.shift();
  if (first.every === null) known.delete(first.id);
  else { first.due = now() + first.every; insert(first); }
  if (timers[0]) host.wake(Math.max(0, timers[0].due - now()));
  world.call(first.run, undefined, ...first.given);
}
