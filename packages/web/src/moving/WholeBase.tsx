import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { loadBase, useBase } from '../state/places.ts';
import { mayUseSnapshots } from '../structure/rights.ts';
import styles from './WholeBase.module.css';

/** The frame of a screen that shows everything in a base. Whoever can't see everything gets a word about it, and the server isn't even asked. */
export function WholeBase({ title, children }: { title: string; children: ReactNode }) {
  const { data: base, error } = useBase();
  if (!base) return error ? <Failed error={error} onRetry={() => { void loadBase(); }} /> : <Loading />;
  return (
    <div className={styles['page']}>
      <header className={styles['header']}><h1>{title}</h1><p>{base.name}</p></header>
      {mayUseSnapshots(base) ? children
        : <Empty title={t('This isn’t open to you')}><p>{t('It would show everything in this base. So only people who manage access here and see every table, field and record can open it.')}</p></Empty>}
    </div>
  );
}
