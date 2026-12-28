import { useMemo, useState } from 'react';
import { locale, t, tCount } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { safeName, saveFile } from '../parts/saveFile.ts';
import { basePlace, goTo } from '../state/place.ts';
import { ChangedList } from './Changed.tsx';
import type { Changed } from './Changed.tsx';
import { reportCsv } from './reportCsv.ts';
import type { ImportResult } from './sendBatches.ts';
import styles from './Report.module.css';

const COUNT = new Intl.NumberFormat(locale());

/** What came in, what was left out and why, and a CSV of the left-out rows. */
export function Report({ result, changed, columnNames, baseName, isNewTable }: {
  result: ImportResult;
  changed: readonly Changed[];
  columnNames: readonly string[];
  baseName: string;
  isNewTable: boolean;
}) {
  const [saved, setSaved] = useState(false);
  const reasons = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of result.leftOut) counts.set(row.reason, (counts.get(row.reason) ?? 0) + 1);
    return [...counts];
  }, [result.leftOut]);
  const download = (): void => {
    saveFile(`${safeName(baseName, 'import')}-left-out.csv`, reportCsv(columnNames, result.leftOut), 'text/csv');
    setSaved(true);
  };
  return (
    <section className={styles['report']} aria-label={t('Import report')}>
      <h3>{result.stopped ? t('Import stopped') : t('Import finished')}</h3>
      <p>{tCount(result.created, '{count} record was imported.', '{count} records were imported.')}</p>
      {isNewTable && result.created === 0 && <p>{t('The table "{name}" was made and is empty. Delete it if you don\'t need it.', { name: baseName.trim() })}</p>}
      {result.leftOut.length === 0 ? <p>{t('No rows were left out.')}</p> : (
        <>
          <p>{tCount(result.leftOut.length, '{count} row was left out.', '{count} rows were left out.')}</p>
          <ul className={styles['reasons']}>
            {reasons.map(([reason, count]) => (
              <li key={reason}><span className={styles['count']}>{COUNT.format(count)}</span> {reason}</li>
            ))}
          </ul>
          <Button onClick={download}>{t('Save left-out rows as CSV')}</Button>
          {saved && <p role="status">{t('The file was saved in your downloads.')}</p>}
        </>
      )}
      <ChangedList changed={changed} columnNames={columnNames} className={styles['reasons']} />
      {!result.stopped && result.leftOut.length === 0 && <p>{t('All rows are in the table.')}</p>}
    </section>
  );
}

/** The buttons below the report. `madeTable`: the table this import made, if it made one. */
export function ReportActions({ baseId, madeTable, onClose }: { baseId: Id<'base'>; madeTable: Id<'table'> | null; onClose: () => void }) {
  return (
    <>
      <Button look={madeTable ? 'plain' : 'main'} onClick={onClose}>{t('Close')}</Button>
      {madeTable && <Button look="main" onClick={() => { onClose(); goTo(basePlace(baseId, { tableId: madeTable })); }}>{t('Open the table')}</Button>}
    </>
  );
}
