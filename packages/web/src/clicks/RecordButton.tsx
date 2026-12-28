import { useSyncExternalStore } from 'react';
import { t } from '@sharetable/shared';
import type { FieldDescription, Id } from '@sharetable/shared';
import { Icon } from '../parts/Icon.tsx';
import { clickKey } from './Clicks.ts';
import type { Shown } from './Clicks.ts';
import { clicks, press, whyNot } from './openClicks.ts';
import styles from './RecordButton.module.css';

const WORDS: Readonly<Record<Shown, string>> = { sent: t('Waiting'), waiting: t('Waiting'), running: t('Running'), done: t('Done'), failed: t('Failed'), already: t('Already running') };
/** The button of a record. `tabIndex` -1 where the keyboard gets to it in another way. */
export function RecordButton({ field, recordId, look, tabIndex = 0 }: { field: FieldDescription; recordId: string; look: { label: string; color: string }; tabIndex?: 0 | -1 }) {
  const key = clickKey({ recordId: recordId as Id<'record'>, fieldId: field.id });
  const now = useSyncExternalStore(clicks.shown.subscribe, () => clicks.shown.get().get(key));
  const isBusy = now === 'sent' || now === 'waiting' || now === 'running';
  const why = whyNot(field);
  return (
    <span className={styles['place']}>
      <button type="button" data-press="" data-hue={look.color} data-now={now} className={styles['button']} tabIndex={tabIndex} aria-disabled={why !== null || isBusy || undefined}
        title={why ?? look.label}
        onMouseDown={(event) => { if (tabIndex === -1) event.preventDefault(); }} onClick={() => { press(field, recordId); }}>
        {isBusy && <i aria-hidden="true" />}{now === 'done' && <Icon name="check" size={12} />}{now === 'failed' && <Icon name="warn" size={12} />}
        <span>{now ? WORDS[now] : look.label}</span>
      </button>
      {now && <span role="status" className="unseen">{t('{where}: {message}', { where: look.label, message: WORDS[now] })}</span>}
    </span>
  );
}
