import { useRef } from 'react';
import { isWriting } from '../state/leaving.ts';
import type { Known } from '../table/TableData.ts';

/**
 * The record to show. If it goes away while somebody writes something in it, what they see stays, so that they can copy it: `isKept`. `found`: undefined while it is
 * on its way, null when it is gone.
 */
export function useKeptRecord(found: Known | null | undefined, recordId: string): { record: Known | null | undefined; isKept: boolean } {
  const last = useRef<{ record: Known; isKept: boolean } | null>(null);
  if (found) last.current = { record: found, isKept: false };
  else if (last.current?.record.id !== recordId) last.current = null;
  // Decided once, at the moment when it goes.
  else if (found === null && !last.current.isKept) last.current = isWriting() ? { ...last.current, isKept: true } : null;
  return found === null && last.current?.isKept ? last.current : { record: found, isKept: false };
}
