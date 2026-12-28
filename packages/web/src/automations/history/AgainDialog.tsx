import { t } from '@sharetable/shared';
import type { BaseDescription, Id, RunView } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { useLoad } from '../../parts/useLoad.ts';
import { useSubmit } from '../../parts/useSubmit.ts';
import { readAutomation } from '../list/automationActions.ts';
import { changeText, changesOfTest } from '../testing/results.ts';
import { againWords } from './againWords.ts';
import styles from './RunPage.module.css';

/** Asks before a run is repeated: which version it will be, and that it changes real data. */
export function AgainDialog({ base, run, onStarted, onClose }: { base: BaseDescription; run: RunView; onStarted: (runId: Id<'run'>) => void; onClose: () => void }) {
  const loaded = useLoad(run.automationId, () => readAutomation(base.id, run.automationId));
  const { busy, submit, error } = useSubmit(async () => {
    const { runId } = await call('runAgain', { params: { baseId: base.id, runId: run.id } });
    onClose();
    onStarted(runId);
  });
  const now = loaded.data;
  const words = now && againWords(run, now);
  const changes = now?.live ? changesOfTest(now.live, null, base) : [];
  const tables = [...Map.groupBy(changes, ({ table }) => table)];
  return (
    <Dialog title={t('Run again?')} onClose={onClose} onSubmit={() => { if (words && !words.why) submit(); }}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!words || words.why !== null}>{changes.length > 0 ? t('Run with real data') : t('Run again')}</Button></>}>
      {loaded.state === 'loading' && <Loading />}
      {loaded.state === 'failed' && <Failed error={loaded.error} onRetry={loaded.reload} />}
      {words && (words.why ? <p>{words.why}</p> : (
        <>
          {words.says.map((text) => <p key={text}>{text}</p>)}
          {tables.length > 0 ? (
            <div className={styles['warning']}><p><strong>{t('This changes real data.')}</strong></p>
              <ul>{tables.map(([table, all]) => <li key={table ?? ''}>{changeText(table, all)}</li>)}</ul></div>
          ) : <p>{t('It only reads. Nothing is changed.')}</p>}
        </>
      ))}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
