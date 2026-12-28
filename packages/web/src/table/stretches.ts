/** Places of a list from the first one up to the last, which isn't included any more. */
export type Stretch = readonly [from: number, to: number];

/** What is still missing of these stretches and so many places around each. No place comes twice. */
export function gapsIn(stretches: readonly Stretch[], ahead: number, count: number, has: (place: number) => boolean): Stretch[] {
  const gaps: Stretch[] = [];
  const found = new Set<number>();
  for (const [from, to] of stretches) {
    const end = Math.min(count, to + ahead);
    const isMissing = (place: number): boolean => place < end && !found.has(place) && !has(place);
    for (let place = Math.max(0, from - ahead); place < end; place += 1) {
      if (!isMissing(place)) continue;
      const first = place;
      while (isMissing(place)) { found.add(place); place += 1; }
      gaps.push([first, place]);
    }
  }
  return gaps;
}
/** The same places in pieces that fit into one answer. */
export const piecesOf = (gaps: readonly Stretch[], size: number): Stretch[] =>
  gaps.flatMap(([from, to]) => Array.from({ length: Math.ceil((to - from) / size) }, (_, index): Stretch => [from + index * size, Math.min(to, from + (index + 1) * size)]));
/** How far a place is from the nearest stretch. 0: it is in one. */
export const distanceTo = (stretches: readonly Stretch[], place: number): number => Math.min(...stretches.map(([from, to]) => Math.max(from - place, place - to + 1, 0)));
/** So many places that can be forgotten, those furthest away first. What is within `ahead` of a stretch stays. */
export const farthest = (places: Iterable<number>, stretches: readonly Stretch[], ahead: number, many: number): number[] =>
  [...places].map((place) => ({ place, distance: distanceTo(stretches, place) })).filter(({ distance }) => distance > ahead).sort((a, b) => b.distance - a.distance).slice(0, many).map(({ place }) => place);
