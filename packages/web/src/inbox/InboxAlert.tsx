import { t } from '@sharetable/shared';
import type { AutomationAlert } from '@sharetable/shared';
import { names } from '../look/names.ts';
import { IconButton } from '../parts/Button.tsx';
import { Say } from '../parts/Say.tsx';
import { When } from '../parts/When.tsx';
import { alertText } from './alerts.ts';
import styles from './InboxRecord.module.css';

/** An automation that failed. It leads to the last run that did. */
export function InboxAlert({ alert, onOpen, onRead }: { alert: AutomationAlert; onOpen: () => void; onRead: (() => void) | null }) {
  const { unread, baseName, error, at, count } = alert;
  return (
    <li className={names(styles['record'], unread && styles['unread'])}>
      <button type="button" className={styles['open']} onClick={onOpen}>
        <span className={styles['name']}>{alertText(alert)}{unread && <span className={styles['hidden']}>{t(', unread')}</span>}</span>
        <span className={styles['where']}>{t('Automation in {base}', { base: baseName })}</span>
        <span className={names(styles['entry'], unread && styles['new'])}><span>{count > 1 ? <Say text="<b>The last time</b> {when}" b={(words) => <strong>{words}</strong>}
          when={<When at={at} />} /> : <When at={at} />}</span>{error && <q>{error}</q>}</span>
      </button>
      <span className={styles['actions']}>{unread && onRead && <IconButton icon="check" label={t('Mark as read')} onClick={onRead} />}</span>
    </li>
  );
}
