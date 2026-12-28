import { useEffect, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';
import { t } from '@sharetable/shared';
import { say } from '../../parts/Toasts.tsx';
import { holdPage } from '../../state/leaving.ts';
import type { After, CellEditorProps } from '../types.ts';
import { useLeave } from './useLeave.ts';

/** What `read` makes of the text: a value, or why it is none. */
export type Read = { value: unknown } | { problem: string };
/**
 * Enter, Tab, Escape and leaving, the same for every editor with something to write in. `old`: the text of the value as it is.
 * Whatever ends it, but Escape, saves what was typed, also when it is taken off the screen. If nothing was typed, nothing is saved.
 */
export function useWritten({ old, start, place, onSave, onClose, read, field, manyLines = false, atRest }: Pick<CellEditorProps, 'field' | 'start' | 'place' | 'onSave' | 'onClose'> & {
  old: string; /** In a record: how the value looks while nobody writes. */ atRest?: string; read: (text: string) => Read; manyLines?: boolean }) {
  const [text, setText] = useState(start ?? old);
  const [problem, setProblem] = useState<string | null>(null);
  const [hasFocus, setFocus] = useState(false);
  /** Something was typed that is neither saved nor given up. */ const [isTyped, setTyped] = useState(start !== null);
  // The same at once, because leaving can follow before anything is drawn again.
  const now = useRef({ text, isTyped });
  const isOver = useRef(false);
  const inCell = place === 'cell';
  const put = (next: string, typed: boolean): void => { now.current = { text: next, isTyped: typed }; setText(next); setTyped(typed); };
  useEffect(() => (isTyped ? holdPage() : undefined), [isTyped]);
  // A value that somebody else saved appears here, unless this person is writing.
  useEffect(() => { if (!now.current.isTyped) { now.current.text = old; setText(old); } }, [old, isTyped]);
  const finish = (after: After): boolean => {
    if (isOver.current) return true;
    if (!now.current.isTyped || now.current.text === old) { isOver.current = inCell; put(old, false); onClose(after); return true; }
    const found = read(now.current.text);
    if ('problem' in found) { setProblem(found.problem); return false; }
    isOver.current = inCell;
    put(now.current.text, false);
    onSave(found.value, after);
    return true;
  };
  /** For a moment when nobody can be shown the problem at the field any more. */
  const leave = (): void => {
    const written = now.current.text;
    if (isOver.current || !now.current.isTyped || finish('gone')) return;
    const found = read(written);
    if ('problem' in found) say(t('{field}: "{text}" was not saved. {problem}.', { field: field.name, text: written.slice(0, 200), problem: found.problem }), { bad: true });
  };
  useLeave(leave);
  return {
    text: atRest !== undefined && !inCell && !hasFocus && text === old ? atRest : text, problem, finish,
    /** The value is chosen in another way, so what was typed doesn't count any more. */
    drop: (): void => { isOver.current = inCell; setProblem(null); put(old, false); },
    onFocus: (): void => { setFocus(true); },
    write: (next: string): void => { isOver.current = false; put(next, true); setProblem(null); },
    onKeyDown(event: KeyboardEvent): void {
      if (event.nativeEvent.isComposing) return;
      if (event.key === 'Escape') {
        event.stopPropagation(); event.preventDefault();
        // Also in a record: leaving comes next, and it must not save what was just given up.
        isOver.current = inCell; setProblem(null); put(old, false);
        onClose('stay');
      } else if (event.key === 'Enter' && (!manyLines || event.ctrlKey || event.metaKey)) { event.stopPropagation(); event.preventDefault(); finish(inCell ? (event.shiftKey ? 'up' : 'down') : 'stay'); }
      else if (event.key === 'Tab' && inCell) { event.stopPropagation(); event.preventDefault(); finish(event.shiftKey ? 'left' : 'right'); } else if (inCell) event.stopPropagation();
    },
    onBlur(event: FocusEvent): void {
      setFocus(false);
      if (event.relatedTarget instanceof Node && event.currentTarget.parentElement?.contains(event.relatedTarget)) return;
      if (!inCell) { finish('gone'); return; }
      leave();
      // Leaving with something that is no value must not lock the person in: in a cell the old value stays.
      if (!isOver.current) { isOver.current = true; now.current.isTyped = false; onClose('gone'); }
    },
  };
}
