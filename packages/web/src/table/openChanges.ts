import type { Id } from '@sharetable/shared';
import { Changes } from './Changes.ts';
import { forgetUnsettled } from './unsettled.ts';

const MOST_TABLES = 10;
/** Used last stands last. */
const kept = new Map<string, Changes>();
/** The changes of a table with their undo list. They stay while the tab lives, whatever is on the screen, for the last tables that were open. */
export function changesOf({ baseId, tableId }: { baseId: string; tableId: string }): Changes {
  const key = `${baseId} ${tableId}`;
  const changes = kept.get(key) ?? new Changes({ baseId: baseId as Id<'base'>, tableId: tableId as Id<'table'> });
  kept.delete(key);
  kept.set(key, changes);
  for (const old of [...kept.keys()].slice(0, Math.max(0, kept.size - MOST_TABLES))) kept.delete(old);
  return changes;
}
/** At the end of a session, so the next person at this computer can't undo or read what the last one did. */
export function forgetChanges(): void {
  for (const changes of kept.values()) changes.close();
  kept.clear();
  forgetUnsettled();
}
