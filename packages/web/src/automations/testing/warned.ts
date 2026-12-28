import type { changesOfTest } from './results.ts';

type Change = ReturnType<typeof changesOfTest>[number];
/** What somebody has already agreed to since the page was opened, by automation. Something new is said again. */
const known = new Map<string, Set<string>>();
const keyOf = ({ table, what }: Change): string => `${table ?? ''} ${what}`;
export const isNew = (automationId: string, changes: readonly Change[]): boolean => changes.some((one) => !known.get(automationId)?.has(keyOf(one)));
export function agree(automationId: string, changes: readonly Change[]): void { known.set(automationId, new Set([...known.get(automationId) ?? [], ...changes.map(keyOf)])); }
