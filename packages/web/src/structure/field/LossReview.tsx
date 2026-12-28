import { t } from '@sharetable/shared';
import type { BaseDescription, CellProblem, FieldDescription, FieldUpdate, ReadCell, TableDescription } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { CellView } from '../../fields/CellView.tsx';
import { textOf } from '../../fields/format.ts';
import { itemsOf, lookOf } from '../../fields/look.ts';
import { SnapshotFirst } from '../../moving/snapshots/SnapshotFirst.tsx';
import { Say } from '../../parts/Say.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import styles from './LossReview.module.css';

const EXAMPLES = 5;
interface Example extends CellProblem { name: string; value: ReadCell | undefined }
/** What a change would take away, from the dry run: how many values, and the first of them. Nothing is saved yet. */
export function LossReview({ base, table, field, answer: { problems, problemCount, warnings } }: {
  base: BaseDescription; table: TableDescription; field: FieldDescription; answer: FieldUpdate;
}) {
  const first = problems.slice(0, EXAMPLES);
  const primary = table.fields.find(({ id }) => id === table.primaryFieldId);
  const read = async (problem: CellProblem): Promise<Example> => {
    const fields = await call('readRecord', { params: { baseId: base.id, tableId: table.id, recordId: problem.recordId } }).then((record) => record.fields, () => ({} as Record<string, unknown>));
    const [named] = primary ? itemsOf(fields[primary.id] as ReadCell | undefined) : [];
    return { ...problem, name: named === undefined || !primary ? t('Unnamed record') : textOf(named, lookOf(primary, base)), value: fields[field.id] as ReadCell | undefined };
  };
  const { data } = useLoad(first.map(({ recordId }) => recordId).join(' '), () => Promise.all(first.map(read)));
  const look = lookOf(field, base);
  return (
    <>
      {problemCount > 0 && (
        <>
          <p><Say count={problemCount} one={'<b>1 value</b> of "{field}" would be lost or cut. This can\'t be undone.'} text={'<b>{count} values</b> of "{field}" would be lost or cut. This can\'t be undone.'}
            field={field.name} b={(words) => <strong>{words}</strong>} /></p>
          <table className={styles['examples']}>
            <thead><tr><th scope="col">{t('Record')}</th><th scope="col">{t('Now')}</th><th scope="col">{t('Why')}</th></tr></thead>
            <tbody>
              {first.map((problem, index) => (
                <tr key={problem.recordId}><th scope="row">{data?.[index]?.name ?? '…'}</th><td>{data?.[index] ? <CellView value={data[index].value} look={look} size="line" />
                  : '…'}</td><td>{problem.message}</td></tr>
              ))}
            </tbody>
          </table>
          {problemCount > EXAMPLES && <p className={styles['more']}>{t('And {count} more.', { count: problemCount - EXAMPLES })}</p>}
          <SnapshotFirst base={base} name={t('Before changing {field}', { field: field.name })} />
        </>
      )}
      <Notices warnings={warnings} />
    </>
  );
}
/** What the server wants the person to know who made the change. */
export const Notices = ({ warnings }: { warnings: readonly string[] }) => (warnings.length > 0 ? <ul
  className={styles['notices']}>{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul> : null);
