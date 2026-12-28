import type { ReactNode } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { OverviewServer } from '@sharetable/shared';
import { sizeText } from '../files/fileKinds.ts';
import { When } from '../parts/When.tsx';
import { Go } from '../shell/Go.tsx';
import { UNKNOWN, numberText, recordsText } from './figures.ts';
import styles from './Overview.module.css';

/** All bases of the installation, only as sums. Whoever runs the server has to know how full it is, not what people call their bases. */
export function WholeServer({ server: { bases, content, used, disk, lastBackup, closed } }: { server: OverviewServer }) {
  return (
    <section className={styles['group']} aria-label={t('Whole server')}>
      <header><h2>{t('Whole server')}</h2><Go to={{ page: 'admin', section: 'server' }}>{t('This server')}</Go></header>
      <dl className={styles['facts']}>
        <Fact name={t('Bases')}>{numberText(bases)}</Fact>
        <Fact name={t('Records')}>{content ? numberText(content.records) : UNKNOWN}</Fact>
        <Fact name={t('Data')}>{content ? sizeText(content.dataBytes) : UNKNOWN}</Fact>
        <Fact name={t('Database file')}>{sizeText(used.database)}</Fact>
        <Fact name={t('All files')}>{sizeText(used.files)}</Fact>
        <Fact name={t('Free on the disk')}>{disk ? sizeText(disk.freeBytes) : t('The system doesn’t say')}</Fact>
        <Fact name={t('Last good backup')}>{lastBackup ? <When at={lastBackup} /> : t('None yet')}</Fact>
      </dl>
      {closed.bases > 0 && <p className={styles['small']}>
        {closed.content ? tCount(closed.bases, '{count} base that you can’t open, together {records}, {data} of data and {files} of files.', '{count} bases that you can’t open, together {records}, {data} of data and {files} of files.',
          { records: recordsText(closed.content.records), data: sizeText(closed.content.dataBytes), files: sizeText(closed.content.fileBytes) })
          : tCount(closed.bases, '{count} base that you can’t open.', '{count} bases that you can’t open.')}
      </p>}
    </section>
  );
}
const Fact = ({ name, children }: { name: string; children: ReactNode }) => <div><dt>{name}</dt><dd>{children}</dd></div>;
