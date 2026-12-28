import { useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { ParcelFileView } from '@sharetable/shared';
import { ApiError } from '../../api/ApiError.ts';
import { call } from '../../api/call.ts';
import { sizeText } from '../../files/fileKinds.ts';
import { FilePicker } from '../../importing/FilePicker.tsx';
import { LeftOutList } from '../../moving/arrival/LeftOutList.tsx';
import { COUNTED } from '../../moving/arrival/reportTexts.ts';
import { Button } from '../../parts/Button.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { MatchPeople } from '../MatchPeople.tsx';
import type { WayProps } from '../MovingIn.tsx';
import { NewBase } from '../NewBase.tsx';
import { withHelp } from '../problems.ts';
import { starterFor } from '../starting.ts';
import { Step } from '../Step.tsx';
import { TableCounts } from '../TableCounts.tsx';
import { useHeld } from '../useHeld.ts';
import { DraftTrouble } from './DraftTrouble.tsx';
import { countsIn, fromText } from './parcelTexts.ts';
import { UploadList } from './UploadList.tsx';
import { useImportDraft } from './useImportDraft.ts';
import styles from '../MovingIn.module.css';

/** A whole base in one file. */
export function ParcelWay({ workspaceId, isShown, onBack, onStarted }: WayProps) {
  const { draft, state } = useImportDraft(workspaceId, 'zip');
  const [name, setName] = useState<string | null>(null);
  const [matchPeople, setMatchPeople] = useState(true);
  const [start] = useState(() => starterFor(workspaceId));
  const { files, uploads } = state;
  const parcel = files.find((file): file is ParcelFileView => file.kind === 'parcel');
  const called = name ?? parcel?.name.slice(0, 255) ?? '';
  useHeld(uploads.length > 0 || name !== null);

  const { busy, submit, error } = useSubmit(async () => {
    const id = draft.id;
    if (!id || !called.trim()) return;
    try {
      // no text: a key
      const move = await withHelp(() => start({ source: `files ${id}`, name: called.trim() }, () => call('startImport', { params: { workspaceId, importId: id }, body: { name: called.trim(), matchPeople } })));
      draft.started();
      onStarted(move);
    } catch (failed) {
      if (!(failed instanceof ApiError) || failed.code !== 'notFound' || !failed.path.includes('importId')) throw failed;
      draft.lose();
    }
  });
  const removal = useSubmit(async () => { if (parcel) await draft.remove(parcel.file); setName(null); });

  return (
    <Step title={t('ZIP file of ShareTable')} isShown={isShown} onBack={onBack} next={parcel && { label: t('Move it here'), busy, run: submit }}>
      {!parcel && uploads.length === 0 && (
        <>
          <p className={styles['text']}>{t('In the other ShareTable, open the menu of the base and choose “Download as a ZIP file”. Bring the file here as it is, without unpacking it.')}</p>
          <FilePicker label={t('Choose the ZIP file')} kind="zip" onFiles={(chosen) => { draft.add(chosen); }} hint={t('Or drop it here.')} />
        </>
      )}
      <DraftTrouble draft={draft} state={state} />
      <UploadList uploads={uploads} onStop={(key) => { draft.stop(key); }} onRetry={(key) => { draft.retry(key); }} />
      {parcel && (
        <>
          <section className={styles['part']} aria-label={t('What is in it')}>
            <h3>{t('What is in it')}</h3>
            <p className={styles['text']}>{fromText(parcel)}</p>
            <p className={styles['soft']}>{parcel.filename}, {sizeText(parcel.size)}. {countsIn(parcel.counts, COUNTED)}</p>
            <TableCounts columns={[t('Fields'), t('Views'), t('Records')]} tables={parcel.tables.map(({ name: table, fields, views, records }) => ({ name: table, numbers: [fields, views, records] }))} />
            <div><Button busy={removal.busy} onClick={removal.submit}>{t('Take another file')}</Button></div>
            <FormError>{removal.error}</FormError>
          </section>
          {parcel.leftCount > 0 && (
            <>
              <p className={styles['text']}>{t('The program that wrote the file says what it couldn’t put in:')}</p>
              <LeftOutList left={parcel.left} level={3} />
              {parcel.leftCount > parcel.left.length && <p className={styles['soft']}>{tCount(parcel.leftCount - parcel.left.length, 'And {count} more, which the report will have.', 'And {count} more, which the report will have.')}</p>}
            </>
          )}
          <MatchPeople checked={matchPeople} onChange={setMatchPeople} />
          <NewBase name={called} onName={setName} error={called.trim() ? null : t('The new base needs a name.')} />
        </>
      )}
      <FormError>{error}</FormError>
    </Step>
  );
}
