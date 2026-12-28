import type { Id, RunList, RunSummary } from '@sharetable/shared';
import { isOver } from '../testing/results.ts';

export type RunFilter = 'all' | 'failed' | 'running';
/** What was read about a run on its own. null: it is gone. */
export type Updates = ReadonlyMap<Id<'run'>, RunSummary | null>;

/** The list with its first page read again: new runs above, and what was fetched before below it. */
export function withFirst(known: RunList, first: RunList): RunList {
  // Then this is all there is, and what is missing in it doesn't belong here any more.
  if (first.next === null) return first;
  const ids = new Set(first.runs.map(({ id }) => id));
  const lastShared = known.runs.findLastIndex(({ id }) => ids.has(id));
  // More came than fit into one page. Older ones are fetched again with "Show more", so that no gap stays unseen.
  if (lastShared < 0) return first;
  const end = first.runs.at(-1)?.queuedAt ?? '';
  const rest = known.runs.slice(lastShared + 1).filter(({ queuedAt }) => queuedAt <= end);
  return { runs: [...first.runs, ...rest], next: rest.length === 0 ? first.next : known.next };
}
/** Runs that were going on and that the first page says nothing about: they can be over by now. */
export function unsure(known: readonly RunSummary[], first: RunList): RunSummary[] {
  const ids = new Set(first.runs.map(({ id }) => id));
  return known.filter(({ id, status }, index) => !isOver(status) && !ids.has(id) && known.findIndex((one) => one.id === id) === index);
}
/** The same rows in the same places, with what is known now. */
export const inPlace = (list: RunList, known: ReadonlyMap<Id<'run'>, RunSummary>): RunList => ({ ...list, runs: list.runs.map((one) => known.get(one.id) ?? one) });
/** Without those that are gone, or that the filter leaves out now. */
export function fitting(list: RunList, updates: Updates, filter: RunFilter): RunList {
  const runs = list.runs.flatMap((one) => { const now = updates.get(one.id); return now === undefined ? [one] : now === null || (filter === 'running' && isOver(now.status)) ? [] : [now]; });
  return { ...list, runs };
}
export const sameRows = (a: RunList, b: RunList): boolean => a.runs.length === b.runs.length && a.runs.every(({ id }, index) => id === b.runs[index]?.id);
export const joined = (list: RunList, page: RunList): RunList => ({ runs: [...list.runs, ...page.runs.filter(({ id }) => !list.runs.some((one) => one.id === id))], next: page.next });
/** How many there are to be shown that aren't on the screen yet. */
export const countNew = (shown: RunList, newest: RunList | null): number => { const ids = new Set(shown.runs.map(({ id }) => id)); return newest?.runs.filter(({ id }) => !ids.has(id)).length ?? 0; };
