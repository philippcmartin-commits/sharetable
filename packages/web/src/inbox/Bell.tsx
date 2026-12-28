import { lazy, Suspense, useState } from 'react';
import { t } from '@sharetable/shared';
import { IconButton } from '../parts/Button.tsx';
import { Loading } from '../parts/Loading.tsx';
import { Popover } from '../parts/Popover.tsx';
import { inbox } from '../state/inbox.ts';
import { useStore } from '../state/store.ts';
import { badge, bellLabel } from './texts.ts';
import styles from './Bell.module.css';

const Inbox = lazy(() => import('./Inbox.tsx'));

/** The bell with the number of unread notifications, and the inbox behind it. */
export function Bell({ mayRead }: { /** Not while viewing as somebody else: that changes nothing. */ mayRead: boolean }) {
  const { unread } = useStore(inbox);
  const [anchor, setAnchor] = useState<Element | null>(null);
  const close = (): void => { setAnchor(null); };
  return (
    <span className={styles['bell']}>
      <IconButton icon="bell" label={bellLabel(unread)} aria-haspopup="dialog" aria-expanded={anchor !== null} onClick={(event) => { setAnchor(anchor ? null : event.currentTarget); }} />
      {unread > 0 && <span aria-hidden="true" className={styles['number']}>{badge(unread)}</span>}
      {anchor && <Popover anchor={anchor} label={t('Notifications')} onClose={close}><div className={styles['panel']}><Suspense fallback={<Loading />}><Inbox mayRead={mayRead} onClose={close} /></Suspense></div></Popover>}
    </span>
  );
}
