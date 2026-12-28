import { t, tCount } from '@sharetable/shared';
import type { InboxRecord as Item } from '@sharetable/shared';
import { names } from '../look/names.ts';
import { IconButton } from '../parts/Button.tsx';
import { When } from '../parts/When.tsx';
import { excerpt, sentence } from './texts.ts';
import styles from './InboxRecord.module.css';

const SHOWN = 3;
/** One record and what happened there, newest first. */
export function InboxRecord({ record, onOpen, onRead, onMute }: { record: Item; onOpen: () => void; onRead: (() => void) | null; onMute: (() => void) | null }) {
  const isUnread = record.unread > 0;
  // What is unread is shown in full, up to what the server sent.
  const entries = record.entries.slice(0, Math.max(SHOWN, record.entries.findLastIndex(({ read }) => !read) + 1));
  const rest = record.total - entries.length;
  return (
    <li className={names(styles['record'], isUnread && styles['unread'])}>
      <button type="button" className={styles['open']} onClick={onOpen}>
        <span className={styles['name']}>{record.name ?? t('A record')}{isUnread && <span className={styles['hidden']}>{tCount(record.unread, ', {count} unread', ', {count} unread')}</span>}</span>
        <span className={styles['where']}>{t('{table} in {base}', { table: record.tableName, base: record.baseName })}{record.muted && t(', muted')}</span>
        {entries.map((entry) => {
          const text = excerpt(entry);
          return (
            <span key={entry.id} className={names(styles['entry'], !entry.read && styles['new'])}>
              <span><strong>{sentence(entry)}</strong> <When at={entry.at} /></span>
              {text && <q>{text}</q>}
            </span>
          );
        })}
        {rest > 0 && <span className={styles['where']}>{tCount(rest, 'and {count} more', 'and {count} more')}</span>}
      </button>
      <span className={styles['actions']}>
        {isUnread && onRead && <IconButton icon="check" label={t('Mark as read')} onClick={onRead} />}
        {onMute && <IconButton icon={record.muted ? 'bell' : 'bellOff'} label={record.muted ? t('Hear of this record again') : t('Mute this record')} onClick={onMute} />}
      </span>
    </li>
  );
}
