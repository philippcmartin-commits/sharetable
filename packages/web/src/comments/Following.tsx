import { useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { RecordNotifications } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Menu } from '../parts/Menu.tsx';
import { tell } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { BODY_OF, choiceOf, levelText } from './levels.ts';
import type { RecordChoice } from './levels.ts';
import type { CommentsPlace } from './place.ts';
import styles from './Following.module.css';

/** How many threads are open, and what the person hears of this record. */
export function Following({ place, openThreads }: { place: CommentsPlace; openThreads: number }) {
  const loaded = useLoad(place.recordId, () => call('readRecordNotifications', { params: { ...place } }));
  const [changed, setChanged] = useState<RecordNotifications | null>(null);
  const [anchor, setAnchor] = useState<Element | null>(null);
  const now = changed ?? loaded.data;
  const set = (choice: RecordChoice): void => { tell(call('setRecordNotifications', { params: { ...place }, body: BODY_OF[choice] }).then(setChanged)); };
  return (
    <div className={styles['following']}>
      <span>{openThreads === 0 ? t('No open threads') : tCount(openThreads, '{count} open thread', '{count} open threads')}</span>
      {now && <Button look="quiet" icon={now.effective === 'off' ? 'bellOff' : 'bell'} aria-haspopup="menu" aria-expanded={anchor !== null} onClick={(event) => { setAnchor(event.currentTarget); }}>{levelText(now)}</Button>}
      {now && anchor && (
        <Menu anchor={anchor} end label={t('Notifications about this record')} onClose={() => { setAnchor(null); }} items={[
          { label: t('As I set it for the base'), checked: choiceOf(now) === 'base', onSelect: () => { set('base'); } },
          { label: t('Mentions and replies to me'), checked: choiceOf(now) === 'mentions', onSelect: () => { set('mentions'); } },
          { label: t('Every comment on this record'), checked: choiceOf(now) === 'comments', onSelect: () => { set('comments'); } },
          { label: t('Nothing'), checked: choiceOf(now) === 'nothing', onSelect: () => { set('nothing'); } },
        ]} />
      )}
    </div>
  );
}
