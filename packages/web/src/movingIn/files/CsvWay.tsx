import { useMemo, useState } from 'react';
import { IMPORT_LIMITS, t, tCount } from '@sharetable/shared';
import type { CsvFile } from '@sharetable/shared';
import { ApiError } from '../../api/ApiError.ts';
import { call } from '../../api/call.ts';
import { FilePicker } from '../../importing/FilePicker.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import type { WayProps } from '../MovingIn.tsx';
import { NewBase, ownTimeZone } from '../NewBase.tsx';
import { withHelp } from '../problems.ts';
import { starterFor } from '../starting.ts';
import { Step } from '../Step.tsx';
import { useHeld } from '../useHeld.ts';
import { DayQuestions } from './DayQuestions.tsx';
import { DraftTrouble } from './DraftTrouble.tsx';
import { LinkOffers } from './LinkOffers.tsx';
import { NumberQuestions } from './NumberQuestions.tsx';
import { SheetCard } from './SheetCard.tsx';
import { dayQuestions, linkOffers, numberQuestions, placeIn, sheetProblem, sheetsOf, startProblem, tablesToSend } from './sheets.ts';
import type { FileChanges } from './sheets.ts';
import { UploadList } from './UploadList.tsx';
import { useImportDraft } from './useImportDraft.ts';
import styles from '../MovingIn.module.css';
import fileStyles from './Files.module.css';

/** Several CSV files become the tables of one new base. */
export function CsvWay({ workspaceId, isShown, onBack, onStarted }: WayProps) {
  const { draft, state } = useImportDraft(workspaceId, 'csv');
  /** One at a time, because each can be very long. */ const [open, setOpen] = useState<number | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [timeZone, setTimeZone] = useState(ownTimeZone);
  const [start] = useState(() => starterFor(workspaceId));
  const [problem, setProblem] = useState<string | null>(null);

  const { files, uploads, links, changes } = state;
  const sheets = useMemo(() => sheetsOf(files.filter((file): file is CsvFile => file.kind === 'csv'), changes), [files, changes]);
  const offers = useMemo(() => linkOffers(sheets, links), [sheets, links]);
  const [days, numbers] = useMemo(() => [dayQuestions(sheets), numberQuestions(sheets)], [sheets]);
  useHeld(uploads.length > 0 || Object.keys(changes).length > 0);
  const called = name ?? sheets[0]?.table ?? '';
  const change = (file: number, next: FileChanges): void => { setProblem(null); draft.edit((all) => ({ ...all, [file]: next })); };

  const { busy, submit, error } = useSubmit(async () => {
    const found = startProblem(sheets, uploads.some(({ state: at }) => at !== 'failed')) ?? (called.trim() ? null : t('The new base needs a name.'));
    setProblem(found);
    const id = draft.id;
    if (found || !id) return;
    const tables = tablesToSend(sheets, links);
    try {
      // no text: a key
      const move = await withHelp(() => start({ source: `files ${id}`, name: called.trim() }, () => call('startImport', { params: { workspaceId, importId: id }, body: { name: called.trim(), timeZone, tables } })));
      draft.started();
      onStarted(move);
    } catch (failed) {
      if (!(failed instanceof ApiError)) throw failed;
      if (failed.code === 'notFound' && failed.path.includes('importId')) { draft.lose(); return; }
      const where = placeIn(failed.path, tables);
      throw where ? new ApiError(failed.code, t('{where}: {message}', { where, message: failed.message }), failed.path, failed.retryAfter) : failed;
    }
  });

  return (
    <Step title={t('CSV files')} isShown={isShown} onBack={onBack} isLong next={{ label: t('Move them here'), busy, disabled: files.length === 0 && uploads.length === 0, run: submit }}>
      <p className={styles['text']}>{t('Each file becomes a table of one new base. ShareTable looks at the files first, so you can check and change everything before you start.')}</p>
      <FilePicker label={files.length === 0 ? t('Choose CSV files') : t('Add more CSV files')} many onFiles={(chosen) => { setProblem(null); draft.add(chosen); }}
        hint={t('Or drop them here. Up to {files} files with {rows} rows together.', { files: IMPORT_LIMITS.files, rows: IMPORT_LIMITS.rows })} />
      <DraftTrouble draft={draft} state={state} />
      <UploadList uploads={uploads} onStop={(key) => { draft.stop(key); }} onRetry={(key) => { draft.retry(key); }} />
      {sheets.length > 0 && (
        <section className={styles['part']} aria-label={t('Tables')}>
          <h3>{tCount(sheets.length, 'One table', '{count} tables')}</h3>
          <ul className={fileStyles['sheets']} aria-label={t('Files that are here')}>
            {sheets.map((sheet) => {
              const { file } = sheet.file;
              return (
                <SheetCard key={file} sheet={sheet} isOpen={open === file} problem={sheetProblem(sheet, sheets)} onOpen={(isOpen) => { setOpen(isOpen ? file : null); }}
                  linked={Object.fromEntries(offers.filter((offer) => offer.isTaken && offer.file === file).map((offer) => [offer.column, offer.to.table]))}
                  onChange={(next) => { change(file, next); }} onRead={(how) => draft.change(file, how)} onRemove={() => draft.remove(file)} />
              );
            })}
          </ul>
        </section>
      )}
      <DayQuestions questions={days} onAnswer={({ file, source }, dayFirst) => {
        const sheet = sheets.find((one) => one.file.file === file);
        if (sheet) change(file, { ...sheet.changes, days: { ...sheet.changes.days, [source]: dayFirst } });
      }} />
      <NumberQuestions questions={numbers} onAnswer={({ file, source }, decimal) => {
        const sheet = sheets.find((one) => one.file.file === file);
        if (sheet) change(file, { ...sheet.changes, decimals: { ...sheet.changes.decimals, [source]: decimal } });
      }} />
      <LinkOffers offers={offers} onLink={(chosen, isTaken) => {
        draft.edit((all) => {
          const next = { ...all };
          for (const { file, column, from } of chosen) {
            const before = next[file] ?? from.changes;
            next[file] = { ...before, links: [...before.links.filter((one) => one !== column), ...(isTaken ? [column] : [])] };
          }
          return next;
        });
      }} />
      {sheets.length > 0 && (
        <NewBase name={called} onName={setName} error={called.trim() ? null : t('The new base needs a name.')}
          zone={{ value: timeZone, onChange: setTimeZone, hint: t('Times in the files that don’t say a zone are taken to be in this one.') }} />
      )}
      <FormError>{problem ?? error}</FormError>
    </Step>
  );
}
