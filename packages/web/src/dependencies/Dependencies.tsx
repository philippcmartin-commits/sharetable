import { locale, t } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Groups } from './Lines.tsx';
import { useDependencies } from './useDependencies.ts';
import styles from './Dependencies.module.css';

/** What uses a field, and what it uses itself. */
export function Dependencies({ baseId, fieldId, inNewTab = false }: { baseId: Id<'base'>; fieldId: Id<'field'>; inNewTab?: boolean }) {
  const loaded = useDependencies(baseId, fieldId);
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  if (!loaded.data) return <Loading />;
  const { usedBy, uses, mayUse } = loaded.data;
  const around = { baseId, path: [fieldId], inNewTab };
  return (
    <div className={styles['all']}>
      <section aria-label={t('Used by')}>
        <h3>{t('Used by')} <span>{usedBy.count.toLocaleString(locale())}</span></h3>
        <Groups side={usedBy} way="usedBy" {...around} />
        {usedBy.count === 0 && !usedBy.hidden && <p className={styles['soft']}>{t('Nothing that you can see uses it.')}</p>}
        {usedBy.hidden && <p className={styles['hidden']}>{t('Something that you can’t see uses it.')}</p>}
      </section>
      {(mayUse.count > 0 || mayUse.hidden) && (
        <section aria-label={t('May use it')}>
          <h3>{t('May use it')} <span>{mayUse.count.toLocaleString(locale())}</span></h3>
          <p className={styles['soft']}>{t('The name of the field stands in quotes in a script. It can also mean something else there.')}</p>
          <Groups side={mayUse} way="usedBy" {...around} />
          {mayUse.hidden && <p className={styles['hidden']}>{t('Something that you can’t see may use it.')}</p>}
        </section>
      )}
      <section aria-label={t('Uses')}>
        <h3>{t('Uses')} <span>{uses.count.toLocaleString(locale())}</span></h3>
        <Groups side={uses} way="uses" {...around} />
        {uses.count === 0 && !uses.hidden && <p className={styles['soft']}>{t('It uses nothing that you can see.')}</p>}
        {uses.hidden && <p className={styles['hidden']}>{t('It uses something that you can’t see, or that is gone.')}</p>}
      </section>
      <p className={styles['soft']}>{t('Only what you can see is listed. Whether a program outside of the app uses this field can’t be known here.')}</p>
    </div>
  );
}
