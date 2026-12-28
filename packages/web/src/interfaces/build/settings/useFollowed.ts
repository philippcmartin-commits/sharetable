import { useRef } from 'react';
import { sameContent } from '../../../drafts/sameContent.ts';

/**
 * For editors that keep what is half-written and tell only what is complete. As long as what comes back is what they told, they stay as they are. Something else
 * comes after an undo or from somebody else, and then they begin anew: `turn` belongs into their `key`.
 */
export function useFollowed<T>(value: T, onChange: (value: T) => void): { turn: number; tell: (value: T) => void } {
  const told = useRef({ value, turn: 0 });
  if (!sameContent(told.current.value, value)) told.current = { value, turn: told.current.turn + 1 };
  return { turn: told.current.turn, tell: (next) => { told.current = { ...told.current, value: next }; onChange(next); } };
}
