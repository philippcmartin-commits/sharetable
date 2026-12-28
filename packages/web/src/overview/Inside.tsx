import type { ReactNode } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { OverviewAnswer, OverviewBase } from '@sharetable/shared';
import { sizeText } from '../files/fileKinds.ts';
import { Go } from '../shell/Go.tsx';
import { basePlace } from '../state/place.ts';
import { UNKNOWN, largestFirst, numberText, trashText } from './figures.ts';
import styles from './Inside.module.css';

/** What is in one base: its tables, the largest first, and everything that is only a number. */
export function Inside({ base, days }: { base: OverviewBase; days: OverviewAnswer['days'] }) {
  const { activity, interfaces, automations, people } = base;
  return (
    <div className={styles['inside']}>
      <dl className={styles['facts']}>
        <Fact name={t('In the trash')}>{trashText(base)}</Fact>
        <Fact name={t('People with a role')}>{people === null ? UNKNOWN : numberText(people)}</Fact>
        <Fact name={t('Interfaces')}>{numberText(interfaces)}</Fact>
        <Fact name={t('Automations on')}>{numberText(automations)}</Fact>
        <Fact name={tCount(days.runs, 'Runs in {count} day', 'Runs in {count} days')}>{activity
          ? <>{numberText(activity.runs)}{activity.failedRuns > 0 && <strong>{tCount(activity.failedRuns, ', {count} failed', ', {count} failed')}</strong>}</> : UNKNOWN}</Fact>
        <Fact name={tCount(days.changes, 'Comments in {count} day', 'Comments in {count} days')}>{activity ? numberText(activity.comments) : UNKNOWN}</Fact>
      </dl>
      {base.tables.length === 0 && <p>{t('This base has no tables yet.')}</p>}
      {base.tables.length > 0 && <table aria-label={t('Tables of {base}', { base: base.name })}>
        <thead><tr><th scope="col">{t('Table')}</th><th scope="col">{t('Records')}</th><th scope="col">{t('Data')}</th><th scope="col">{t('Files')}</th></tr></thead>
        <tbody>
          {largestFirst(base.tables).map(({ id, name, content }) => (
            <tr key={id}>
              <th scope="row"><Go to={basePlace(base.id, { tableId: id })}>{name}</Go></th>
              <td>{content ? numberText(content.records) : UNKNOWN}</td><td>{content ? sizeText(content.dataBytes) : UNKNOWN}</td><td>{content ? sizeText(content.fileBytes) : UNKNOWN}</td>
            </tr>
          ))}
        </tbody>
      </table>}
    </div>
  );
}
const Fact = ({ name, children }: { name: string; children: ReactNode }) => <div><dt>{name}</dt><dd>{children}</dd></div>;
