import { t } from '@sharetable/shared';
import type { InboxWarning as Warning } from '@sharetable/shared';
import { names } from '../look/names.ts';
import { IconButton } from '../parts/Button.tsx';
import { Say } from '../parts/Say.tsx';
import { When } from '../parts/When.tsx';
import { warningPlace, warningText } from './warnings.ts';
import styles from './InboxRecord.module.css';

/** Something about the server that whoever manages the settings has to look after. It goes when the reason is gone, not when it is read. */
export function InboxWarning({ warning, onOpen, onRead }: { warning: Warning; onOpen: () => void; onRead: (() => void) | null }) {
  const { unread, kind, since } = warning;
  return (
    <li className={names(styles['record'], unread && styles['unread'])}>
      <button type="button" className={styles['open']} onClick={onOpen}>
        <span className={styles['name']}>{warningText(warning)}{unread && <span className={styles['hidden']}>{t(', unread')}</span>}</span>
        <span className={styles['where']}>{warningPlace(warning)}</span>
        <span className={names(styles['entry'], unread && styles['new'])}><span>{kind === 'lowSpace' ? <Say text="Seen {when}" when={<When at={since} />} /> : <Say text="The last one {when}" when={<When at={since} />} />}</span></span>
      </button>
      <span className={styles['actions']}>{unread && onRead && <IconButton icon="check" label={t('Mark as read')} onClick={onRead} />}</span>
    </li>
  );
}
