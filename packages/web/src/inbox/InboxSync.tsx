import { t } from '@sharetable/shared';
import type { SyncNews } from '@sharetable/shared';
import { names } from '../look/names.ts';
import { IconButton } from '../parts/Button.tsx';
import { When } from '../parts/When.tsx';
import { newsText } from './syncNews.ts';
import styles from './InboxRecord.module.css';

/** A sync that rests, or records that left a copy because of what this person wrote. */
export function InboxSync({ news, onOpen, onRead }: { news: SyncNews; onOpen: () => void; onRead: (() => void) | null }) {
  const { unread, baseName, tableName, at } = news;
  return (
    <li className={names(styles['record'], unread && styles['unread'])}>
      <button type="button" className={styles['open']} onClick={onOpen}>
        <span className={styles['name']}>{newsText(news)}{unread && <span className={styles['hidden']}>{t(', unread')}</span>}</span>
        <span className={styles['where']}>{`${baseName} / ${tableName}`}</span>
        <span className={names(styles['entry'], unread && styles['new'])}><span><When at={at} /></span></span>
      </button>
      <span className={styles['actions']}>{unread && onRead && <IconButton icon="check" label={t('Mark as read')} onClick={onRead} />}</span>
    </li>
  );
}
