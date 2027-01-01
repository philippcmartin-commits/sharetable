import type { RefObject } from 'react';
import { t } from '@toastable/shared';
import { messageOf } from '../api/ApiError.ts';
import { createStore, useStore } from '../state/store.ts';
import { names } from '../look/names.ts';
import { Button, IconButton } from './Button.tsx';
import { Icon } from './Icon.tsx';
import { modals } from './useModal.ts';
import styles from './Toasts.module.css';

interface Toast { id: number; text: string; bad: boolean; topic?: string | undefined; action?: { label: string; run: () => void } | undefined }
const toasts = createStore<readonly Toast[]>([]);
let last = 0;
const drop = (id: number): void => { toasts.set((all) => all.filter((toast) => toast.id !== id)); };

/** A short message at the bottom. Errors stay until someone closes them. A message with the same topic replaces the one before. Gives back what takes it away. */
export function say(text: string, { bad = false, stays = bad, action, topic }: { bad?: boolean; stays?: boolean; action?: Toast['action']; topic?: string } = {}): () => void {
  const id = ++last;
  toasts.set((all) => [...all.filter((toast) => toast.text !== text && (topic === undefined || toast.topic !== topic)).slice(-3), { id, text, bad, topic, action }]);
  if (!stays) setTimeout(() => { drop(id); }, action ? 12_000 : 5000);
  return () => { drop(id); };
}
/** What was done, and what follows from it. That stays until someone closes it. */
export function sayWith(done: string, warnings: readonly string[]): void {
  say(done);
  for (const warning of warnings) say(warning, { stays: true });
}
/** For work that a click started: a failure is told, and nobody has to wait for the promise. */
export const tell = (work: Promise<unknown>): void => { work.catch((error: unknown) => { say(messageOf(error), { bad: true }); }); };

/** Everything outside of an open window is inert: covered, not to be clicked, and not read out. So each window has a place for messages, and the topmost shows them. */
export function Toasts({ within }: { within?: RefObject<HTMLDialogElement | null> }) {
  const [all, top] = [useStore(toasts), useStore(modals).at(-1)];
  return (
    <div className={names(styles['toasts'], within && styles['above'])} role="region" aria-label={t('Messages')} aria-live="polite">
      {(top === undefined ? !within : within?.current === top) && all.map(({ id, text, bad, action }) => (
        <div key={id} className={bad ? styles['bad'] : styles['toast']}>
          {bad && <Icon name="warn" />}<p>{text}</p>
          {action && <Button look="quiet" onClick={() => { drop(id); action.run(); }}>{action.label}</Button>}
          <IconButton icon="cross" label={t('Close message')} onClick={() => { drop(id); }} />
        </div>
      ))}
    </div>
  );
}
