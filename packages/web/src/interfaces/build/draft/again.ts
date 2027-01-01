import type { DashboardItem, PageConfig } from '@toastable/shared';
import type { History } from '../../../drafts/history.ts';
import { sameContent } from '../../../drafts/sameContent.ts';

type Items = readonly DashboardItem[];
/** Something on a dashboard, by its place among what stood there when somebody laid hands on it. Items have no ID, and a place means something else as soon as another one comes or goes. */
export interface ItemAt { items: Items; index: number }
const NONE: Items = [];
export const itemsIn = (config: PageConfig): Items => (config.type === 'dashboard' ? config.items : NONE);

/** Its place after one change. null: gone, or it can't be told which one it is now. */
function after(was: Items, index: number, now: Items): number | null {
  const one = was[index];
  if (!one) return null;
  if (now[index] === one) return index;
  const same = now.indexOf(one);
  if (same >= 0) return same;
  // Everything else stands where it stood, so this is still the one, whatever was changed in it, and even if another one says the same.
  if (was.length === now.length && now[index]?.kind === one.kind && was.filter((other, at) => !sameContent(other, now[at])).length < 2) return index;
  const alike = (items: Items): number[] => items.flatMap((other, at) => (sameContent(other, one) ? [at] : []));
  const [before, found] = [alike(was), alike(now)];
  // Of several that say the same none has been added or taken away, so their order tells which is which.
  return before.length === found.length ? found[before.indexOf(index)] ?? null : null;
}
/** The versions from one to the other, as far as they are known. From one to the next there is a single change, so an item is found where the two ends alone wouldn't tell. */
function versions({ past, now, future }: History<PageConfig>, from: Items, to: Items): Items[] {
  const all = [...past.map(({ value }) => itemsIn(value)), itemsIn(now), ...future.toReversed().map(({ value }) => itemsIn(value))];
  const near = all.map((_, at) => at).sort((a, b) => Math.abs(a - past.length) - Math.abs(b - past.length));
  const place = (items: Items): number | undefined => near.find((at) => all[at] === items) ?? near.find((at) => sameContent(all[at], items));
  const [start, end] = [place(from), place(to)];
  if (start === undefined || end === undefined) return [to];
  return start <= end ? all.slice(start + 1, end + 1) : all.slice(end, start).reverse();
}
/** Where it stands in another version, usually the draft as it is now. null: nowhere for certain, and then nothing may be done with it. */
export function again(history: History<PageConfig>, { items, index }: ItemAt, to: Items = itemsIn(history.now)): number | null {
  if (items === to) return index in items ? index : null;
  let [was, at]: [Items, number | null] = [items, index];
  for (const next of versions(history, items, to)) { at = after(was, at, next); if (at === null) return null; was = next; }
  return at !== null && at in to ? at : null;
}
/** A place among the others, as the draft is now: before the one that it was before, or else behind the one that it was behind. `from`: the item that is moved. null: a new one. */
export function placeAgain(history: History<PageConfig>, items: Items, from: number | null, place: number): number | null {
  const others = items.map((_, index) => index).filter((index) => index !== from);
  const moving = from === null ? null : again(history, { items, index: from });
  const find = (index: number | undefined): number | null => {
    const found = index === undefined ? null : again(history, { items, index });
    return found === null ? null : found - (moving !== null && moving < found ? 1 : 0);
  };
  const next = others[place];
  if (next === undefined) return itemsIn(history.now).length - (moving === null ? 0 : 1);
  const [before, behind] = [find(next), find(others[place - 1])];
  return before ?? (behind === null ? null : behind + 1);
}
