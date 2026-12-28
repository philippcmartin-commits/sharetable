import { t, tCount } from '@sharetable/shared';
import type { LeftOut } from '@sharetable/shared';
import { LeftOutList } from '../moving/arrival/LeftOutList.tsx';
import styles from './MovingIn.module.css';

/** What will be missing or different, as far as it can be said before. `more`: so many that aren't in the list. */
export function StaysBehind({ left, more }: { left: readonly LeftOut[]; more: number }) {
  if (left.length === 0 && more === 0) return <p>{t('As far as can be seen now, everything comes along.')}</p>;
  return (
    <div className={styles['left']}>
      <p className={styles['soft']}>{t('This is what can be said before anything is read. The report of the new base has all of it.')}</p>
      <LeftOutList left={left} when="before" level={3} />
      {more > 0 && <p className={styles['soft']}>{tCount(more, 'And {count} more, which the report will have.', 'And {count} more, which the report will have.')}</p>}
    </div>
  );
}
