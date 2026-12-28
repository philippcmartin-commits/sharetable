import { t } from '@sharetable/shared';
import type { AccessNews } from '@sharetable/shared';
import { names } from '../look/names.ts';
import { IconButton } from '../parts/Button.tsx';
import { When } from '../parts/When.tsx';
import { accessText, whereOf } from './accessNews.ts';
import styles from './InboxRecord.module.css';

/** A role or a right that somebody gave this person. */
export function InboxAccess({ news, onOpen, onRead }: { news: AccessNews; onOpen: () => void; onRead: (() => void) | null }) {
  const { unread, at } = news;
  return (
    <li className={names(styles['record'], unread && styles['unread'])}>
      <button type="button" className={styles['open']} onClick={onOpen}>
        <span className={styles['name']}>{accessText(news)}{unread && <span className={styles['hidden']}>{t(', unread')}</span>}</span>
        <span className={styles['where']}>{whereOf(news)}</span>
        <span className={names(styles['entry'], unread && styles['new'])}><span><When at={at} /></span></span>
      </button>
      <span className={styles['actions']}>{unread && onRead && <IconButton icon="check" label={t('Mark as read')} onClick={onRead} />}</span>
    </li>
  );
}
