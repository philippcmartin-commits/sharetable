import { isActorOperand } from './operators.ts';

/** Conditions with "all of" and "any of", nested up to five levels. The leaf differs by place, the shape does not. */
export interface Group<Leaf> { match: 'all' | 'any'; items: (Leaf | Group<Leaf>)[] }
export const MAX_FILTER_DEPTH = 5;
/** Of one filter in all its groups together. Each is asked for every record. */
export const MAX_CONDITIONS = 200;
export const isGroup = <Leaf>(item: Leaf | Group<Leaf>): item is Group<Leaf> => typeof item === 'object' && item !== null && 'items' in item;
export function leavesOf<Leaf>(group: Group<Leaf>): Leaf[] {
  return group.items.flatMap((item) => (isGroup(item) ? leavesOf(item) : [item]));
}
/** Triggers and steps have no current user, so they can't use a view for which this is true. */
export const asksForUser = <Leaf extends { value?: unknown }>(filter: Group<Leaf>): boolean => leavesOf(filter).some(({ value }) => isActorOperand(value));
/** Of filters that are asked for the same records. */
export const areFewConditions = (filters: readonly Group<unknown>[]): boolean => filters.reduce((sum, filter) => sum + leavesOf(filter).length, 0) <= MAX_CONDITIONS;
export const hasEmptySubgroup = <Leaf>(group: Group<Leaf>): boolean =>
  group.items.some((item) => isGroup(item) && (item.items.length === 0 || hasEmptySubgroup(item)));
