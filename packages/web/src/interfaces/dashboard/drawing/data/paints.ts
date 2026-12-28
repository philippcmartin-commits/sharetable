import type { CSSProperties } from 'react';
import type { ChartGroup } from '@sharetable/shared';

/** `hue`: what people chose for the option. `slot`: one of the colours in `tokens.css`, from 1. */
export type Paint = { hue: string } | { slot: number } | 'other' | 'empty';
/** More colours than this can't be told apart. */
export const MOST_PAINTS = 8;
/** Which group has which colour. Kept while a chart is open, so that a filter takes groups away without giving the others new colours. */
export type Slots = ReadonlyMap<string, number>;

/** With the type, because the text "1" and the number 1 are two groups. */
const nameOf = ({ key }: ChartGroup): string => `${typeof key} ${key}`;
/** At most `MOST_PAINTS` groups, without the rest. */
export function slotsFor(groups: readonly ChartGroup[], kept: Slots): Slots {
  const now = new Map<string, number>();
  const names = groups.filter((group) => !group.isRest).map(nameOf);
  const isFree = (slot: number): boolean => ![...now.values()].includes(slot);
  for (const name of names) { const old = kept.get(name); if (old !== undefined && isFree(old)) now.set(name, old); }
  let next = 1;
  for (const name of names) {
    if (now.has(name)) continue;
    while (!isFree(next)) next += 1;
    now.set(name, next);
  }
  return new Map([...kept, ...now]);
}
export const haveHues = (groups: readonly ChartGroup[]): boolean => groups.some((group) => group.color !== null);
export function paintOf(group: ChartGroup, isHued: boolean, slots: Slots): Paint {
  if (group.isRest) return 'other';
  if (group.color !== null) return { hue: group.color };
  return isHued ? 'empty' : { slot: slots.get(nameOf(group)) ?? 1 };
}
/** Gives an element `--paint`. */
export function paintProps(paint: Paint): { 'data-hue'?: string; style: CSSProperties } {
  const [value, hue] = typeof paint === 'string' ? [`var(--chart-${paint})`] : 'slot' in paint ? [`var(--chart-${paint.slot})`] : ['var(--hue)', paint.hue];
  return { ...(hue === undefined ? {} : { 'data-hue': hue }), style: { '--paint': value } as CSSProperties };
}
