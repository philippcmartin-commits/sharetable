import type { ReactNode } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { BaseDescription, ComparedField } from '@sharetable/shared';
import { Say } from '../../parts/Say.tsx';
import { Go } from '../../shell/Go.tsx';
import { basePlace } from '../../state/place.ts';
import { Portion } from './Portion.tsx';
import { sortCompared, writtenText } from './reportTexts.ts';
import styles from './Arrival.module.css';

/** Formulas and the like are worked out anew. Here is where that gave something else than before. */
export function Compared({ base, compared }: { base: BaseDescription; compared: readonly ComparedField[] }) {
  if (compared.length === 0) return null;
  const { different, written, same } = sortCompared(compared);
  return (
    <section className={styles['part']} aria-label={t('Results')}>
      <h2>{t('Results')}</h2>
      <p>{t('Formulas and other results were worked out again here and compared with what was shown before.')} {sameText(same, compared.length)}</p>
      {different.length > 0 && (
        <Portion items={different} className={styles['fields']}>
          {(field) => (
            <>
              <h3 className={styles['foreign']}>{field.where}</h3>
              <p>{otherText(field)}{field.rounded + field.otherForm > 0 && ` ${t('Also {what}.', { what: writtenText(field) })}`}</p>
              <Examples base={base} field={field} />
            </>
          )}
        </Portion>
      )}
      {written.length > 0 && (
        <>
          <h3>{t('Only written in another way')}</h3>
          <Portion items={written} className={styles['entries']}>{(field) => <p><span className={styles['foreign']}>{field.where}</span><span className={styles['soft']}>: {writtenText(field)}</span></p>}</Portion>
        </>
      )}
    </section>
  );
}
const otherText = ({ different, records }: ComparedField): string => (records === 1 ? t('1 of 1 record shows another value.')
  : tCount(different, '{count} of {records} records shows another value.', '{count} of {records} records show another value.', { records }));
function sameText(same: number, all: number): string {
  if (same === all) return t('All of them are the same.');
  return same === 0 ? tCount(all, 'None of {count} field are the same everywhere.', 'None of {count} fields are the same everywhere.')
    : tCount(same, '{count} of {all} fields is the same everywhere.', '{count} of {all} fields are the same everywhere.', { all });
}
const unseen = (words: ReactNode) => <span className="unseen">{words}</span>;
function Examples({ base, field: { tableId, where, examples, different } }: { base: BaseDescription; field: ComparedField }) {
  if (examples.length === 0) return null;
  // The table can have been deleted since.
  const isThere = base.tables.some(({ id }) => id === tableId);
  return (
    <table className={styles['examples']}>
      <caption>{examples.length < different ? <Say text="Some of them<unseen> in {where}</unseen>" where={where} unseen={unseen} /> : <Say text="All of them<unseen> in {where}</unseen>" where={where} unseen={unseen} />}</caption>
      <thead><tr><th scope="col">{t('Before')}</th><th scope="col">{t('Here')}</th>{isThere && <th scope="col"><span className="unseen">{t('Record')}</span></th>}</tr></thead>
      <tbody>
        {examples.map(({ recordId, there, here }) => (
          <tr key={recordId}><td><Value text={there} /></td><td><Value text={here} /></td>{isThere && <td><Go to={basePlace(base.id, { tableId, recordId })}>{t('Open record')}</Go></td>}</tr>
        ))}
      </tbody>
    </table>
  );
}
const Value = ({ text }: { text: string }) => (text === '' ? <span className={styles['soft']}>{t('Empty')}</span> : <span className={styles['foreign']}>{text}</span>);
