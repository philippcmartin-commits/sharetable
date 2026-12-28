import { useEffect } from 'react';
import { t } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { useStore } from '../state/store.ts';
import type { TableData } from '../table/TableData.ts';
import styles from './NewRecordButton.module.css';

/** In the bar above the records, so that nobody has to go to the end of the list. Where room is short only its picture is seen. */
export function NewRecordButton({ data: { adder } }: { data: TableData }) {
  const { run } = useStore(adder);
  useEffect(() => { adder.set((now) => ({ ...now, hasBar: true })); return () => { adder.set((now) => ({ ...now, hasBar: false })); }; }, [adder]);
  return run && <span className={styles['new']}><Button icon="plus" title={t('New record')} onClick={run}>{t('New record')}</Button></span>;
}
