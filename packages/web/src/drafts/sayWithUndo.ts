import { t } from '@toastable/shared';
import { say } from '../parts/Toasts.tsx';
import type { Store } from '../state/store.ts';

interface Undoable { readonly draft: unknown; readonly state: Pick<Store<unknown>, 'subscribe'>; undo(): unknown }
/** Says what was just done, with an "Undo" for exactly that. As soon as something else is changed the message goes away, because "Undo" would take back the other thing. */
export function sayWithUndo(text: string, open: Undoable, { onUndone, topic }: { onUndone?: () => void; topic?: string } = {}): void {
  const done = open.draft;
  const isLast = (): boolean => open.draft === done;
  const drop = say(text, { ...(topic ? { topic } : {}), action: { label: t('Undo'), run: () => { stop(); if (!isLast()) return; open.undo(); onUndone?.(); } } });
  const stop = open.state.subscribe(() => { if (!isLast()) { stop(); drop(); } });
}
