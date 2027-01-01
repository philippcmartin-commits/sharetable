import { t } from '@toastable/shared';
import type { PageButton } from '@toastable/shared';
import { Sure } from '../parts/Sure.tsx';
import { createStore, useStore } from '../state/store.ts';

const asked = createStore<{ button: PageButton; onYes: () => Promise<unknown> | void } | null>(null);
/** Asks what the button wants to have asked. Deleting always asks, whatever its settings say. */
export function askFirst(button: PageButton | undefined, onYes: () => Promise<unknown> | void): void {
  if (button && (button.asks || button.removes)) asked.set({ button, onYes }); else void onYes();
}
/** It lives outside of the button, because its row can scroll away or change while somebody reads the question. */
export function ClickAsked() {
  const now = useStore(asked);
  if (!now) return null;
  const { button: { label, asks, removes }, onYes } = now;
  const text = removes ? t('The record goes to the trash, and somebody who works in the base can bring it back.') : t('“{name}” does this for the record you clicked.', { name: label });
  return <Sure title={asks?.title.trim() || t('Are you sure?')} text={asks?.text.trim() || text}
    button={asks?.yes.trim() || (removes ? t('Delete') : t('Yes, go on'))} look={removes ? 'danger' : 'main'} onYes={async () => { await onYes(); }} onClose={() => { asked.set(null); }} />;
}
