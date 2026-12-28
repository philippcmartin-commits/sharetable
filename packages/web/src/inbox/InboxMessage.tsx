import { t } from '@sharetable/shared';
import type { AutomationMessage } from '@sharetable/shared';
import { names } from '../look/names.ts';
import { IconButton } from '../parts/Button.tsx';
import { When } from '../parts/When.tsx';
import styles from './InboxRecord.module.css';

/** What an automation tells this person. The server has already taken out what they may not see. */
export function InboxMessage({ message, onOpen, onRead }: { message: AutomationMessage; onOpen: () => void; onRead: (() => void) | null }) {
  const { unread, baseName, record, text, at } = message;
  return (
    <li className={names(styles['record'], unread && styles['unread'])}>
      <button type="button" className={styles['open']} onClick={onOpen}>
        <span className={styles['name']}>{record?.name ?? t('Message of an automation')}{unread && <span className={styles['hidden']}>{t(', unread')}</span>}</span>
        <span className={styles['where']}>{record?.name ? t('{base}, message of an automation', { base: baseName }) : baseName}</span>
        <span className={names(styles['entry'], unread && styles['new'])}><span className={styles['message']}>{text}</span><span><When at={at} /></span></span>
      </button>
      <span className={styles['actions']}>{unread && onRead && <IconButton icon="check" label={t('Mark as read')} onClick={onRead} />}</span>
    </li>
  );
}
/** null: all of them. */
export const withMessageRead = (messages: readonly AutomationMessage[], id: string | null): AutomationMessage[] => messages.map((one) => (id === null || one.id === id ? { ...one, unread: false } : one));
