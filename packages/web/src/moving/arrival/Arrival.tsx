import type { ReactNode } from 'react';
import { locale, t } from '@sharetable/shared';
import type { ArrivalReport, BaseDescription } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { Empty, Failed, Loading } from '../../parts/Loading.tsx';
import { Say } from '../../parts/Say.tsx';
import { safeName, saveFile } from '../../parts/saveFile.ts';
import { useLoad } from '../../parts/useLoad.ts';
import { Go } from '../../shell/Go.tsx';
import { basePlace } from '../../state/place.ts';
import { useBase } from '../../state/places.ts';
import { WholeBase } from '../WholeBase.tsx';
import { Compared } from './Compared.tsx';
import { LeftOutList } from './LeftOutList.tsx';
import { COUNTED, differenceText, moreText, summaryText } from './reportTexts.ts';
import styles from './Arrival.module.css';

const moment = new Intl.DateTimeFormat(locale(), { dateStyle: 'long', timeStyle: 'short' });

/** What came along when this base was restored or moved in, and what didn't. */
export default function Arrival() {
  const base = useBase().data;
  return (
    <WholeBase title={t('What came along')}>
      {base && (base.arrived ? <Load key={base.id} base={base} /> : <Empty title={t('This base began here')}><p>{t('Only bases that were duplicated, restored from a snapshot or moved in have a report.')}</p></Empty>)}
    </WholeBase>
  );
}
function Load({ base }: { base: BaseDescription }) {
  const loaded = useLoad<ArrivalReport>(base.id, () => call('readArrivalReport', { params: { baseId: base.id } }));
  if (loaded.state === 'loading') return <Loading what={t('Loading the report')} />;
  if (loaded.state === 'failed') return <Failed error={loaded.error} onRetry={loaded.reload} />;
  return <Report base={base} report={loaded.data} />;
}
function Report({ base, report }: { base: BaseDescription; report: ArrivalReport }) {
  const { from, arrivedAt, counts, compared, secrets, left, more } = report;
  const here = momentText(arrivedAt);
  const save = (): void => { saveFile(`${safeName(base.name, 'base')}-what-came-along.json`, JSON.stringify(report, null, 2), 'application/json'); };
  return (
    <>
      <div className={styles['head']}>
        <p className={styles['summary']}>{summaryText(report)}</p>
        <p className={styles['soft']}>
          <Whence program={from.program} at={momentText(from.readAt)} /> {here ? t('Here since {at}.', { at: here }) : t('Here since an unknown day.')}
        </p>
        <div><Button icon="download" onClick={save}>{t('Save the report as a file')}</Button></div>
      </div>
      <section className={styles['part']} aria-label={t('Counted')}>
        <h2>{t('Counted on both sides')}</h2>
        <table className={styles['counts']}>
          <thead><tr><th scope="col"><span className="unseen">{t('What')}</span></th><th scope="col">{t('Before')}</th><th scope="col">{t('Here')}</th><th scope="col"><span className="unseen">{t('Difference')}</span></th></tr></thead>
          <tbody>
            {counts.map((one) => (
              <tr key={one.what}><th scope="row">{COUNTED[one.what]}</th><td>{one.there.toLocaleString(locale())}</td><td>{one.here.toLocaleString(locale())}</td><td className={styles['difference']}>{differenceText(one)}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
      {secrets.length > 0 && (
        <section className={styles['part']} aria-label={t('Secrets to enter again')}>
          <h2>{t('Secrets to enter again')}</h2>
          <p>
            <Say text="Scripts here use these secrets, and secrets never come along. Enter them with the same names under <link>Automations</link>, in the menu for scripts, and allow the scripts to use them."
              link={(words) => <Go to={basePlace(base.id, { part: 'automations' })}>{words}</Go>} />
          </p>
          <ul className={styles['secrets']}>{secrets.map((name) => <li key={name}><code>{name}</code></li>)}</ul>
        </section>
      )}
      <Compared base={base} compared={compared} />
      <LeftOutList left={left} />
      {more > 0 && <p className={styles['full']}>{moreText(more)}</p>}
    </>
  );
}
function Whence({ program, at }: { program: string; at: string | null }) {
  const foreign = (words: ReactNode) => <span className={styles['foreign']}>{words}</span>;
  return at === null ? <Say text="From <foreign>{program}</foreign>, as it was on an unknown day." program={program} foreign={foreign} />
    : <Say text="From <foreign>{program}</foreign>, as it was on {at}." program={program} at={at} foreign={foreign} />;
}
/** null: nobody knows it. */
const momentText = (at: string): string | null => { const time = Date.parse(at); return Number.isNaN(time) ? null : moment.format(time); };
