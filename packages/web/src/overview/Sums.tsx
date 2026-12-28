import type { ReactNode } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { OverviewAnswer, OverviewBase } from '@sharetable/shared';
import { sizeText } from '../files/fileKinds.ts';
import { UNKNOWN, changesOf, numberText, sumOf, tablesText } from './figures.ts';
import styles from './Sums.module.css';

/** Everything together, large. */
export function Sums({ bases, days }: { bases: readonly OverviewBase[]; days: OverviewAnswer['days'] }) {
  const [records, trashed, data, files, fileBytes] = [
    sumOf(bases, ({ content }) => content?.records), sumOf(bases, ({ content }) => content?.trashed), sumOf(bases, ({ content }) => content?.dataBytes),
    sumOf(bases, ({ content }) => content?.files), sumOf(bases, ({ content }) => content?.fileBytes),
  ];
  const changes = sumOf(bases, ({ activity }) => changesOf(activity));
  return (
    <dl className={styles['sums']} aria-label={t('All together')}>
      <Sum name={t('Bases')} value={numberText(bases.length)}>{tablesText(bases.reduce((sum, { tables }) => sum + tables.length, 0))}</Sum>
      <Sum name={t('Records')} value={records === null ? UNKNOWN : numberText(records)}>{trashed !== null && trashed > 0 && t('and {count} in the trash', { count: trashed })}</Sum>
      <Sum name={t('Data')} value={data === null ? UNKNOWN : sizeText(data)} />
      <Sum name={t('Files')} value={fileBytes === null ? UNKNOWN : sizeText(fileBytes)}>{files !== null && tCount(files, '{count} file', '{count} files')}</Sum>
      <Sum name={t('Changes')} value={changes === null ? UNKNOWN : numberText(changes)}>{tCount(days.changes, 'in {count} day', 'in {count} days')}</Sum>
    </dl>
  );
}
const Sum = ({ name, value, children }: { name: string; value: string; children?: ReactNode }) => (
  <div><dt>{name}</dt><dd>{value === UNKNOWN ? <><span aria-hidden="true">{UNKNOWN}</span><span className="unseen">{t('Still being counted')}</span></> : value}</dd>{children && <dd className={styles['more']}>{children}</dd>}</div>
);
