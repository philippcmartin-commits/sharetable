import { t } from '@sharetable/shared';
import { IconButton } from '../parts/Button.tsx';
import { say, tell } from '../parts/Toasts.tsx';
import { useStore } from '../state/store.ts';
import type { Changes } from '../table/Changes.ts';

/** Takes back or repeats the last change of these records, and says before which one that is. */
export function UndoButtons({ changes }: { changes: Changes }) {
  const { undo, redo } = useStore(changes.state);
  const step = (direction: 'undo' | 'redo'): void => {
    tell(changes[direction]().then((label) => {
      if (label !== null) say(direction === 'undo' ? t('Undone: {what}', { what: label }) : t('Done again: {what}', { what: label }), { topic: 'change' });
    }));
  };
  const [lastDone, lastUndone] = [undo.at(-1)?.label, redo.at(-1)?.label];
  return (
    <>
      <IconButton icon="undo" label={lastDone === undefined ? t('Nothing to undo') : t('Undo: {what} (Ctrl+Z)', { what: lastDone })} disabled={lastDone === undefined} onClick={() => { step('undo'); }} />
      <IconButton icon="redo" label={lastUndone === undefined ? t('Nothing to redo') : t('Redo: {what} (Ctrl+Y)', { what: lastUndone })} disabled={lastUndone === undefined} onClick={() => { step('redo'); }} />
    </>
  );
}
