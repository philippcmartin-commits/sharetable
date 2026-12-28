import { useEffect, useMemo, useRef, useState } from 'react';
import { t, tableNameFromFile, tCount, uniqueColumnNames } from '@sharetable/shared';
import type { BaseDescription, FieldDescription, Id, Separator } from '@sharetable/shared';
import { messageOf } from '../api/ApiError.ts';
import { SnapshotFirst } from '../moving/snapshots/SnapshotFirst.tsx';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { Loading } from '../parts/Loading.tsx';
import { Select } from '../parts/Select.tsx';
import { TextField } from '../parts/TextField.tsx';
import {
  defaultMapping, defaultNewColumns, mappingProblem, newTableFields, newTableProblem,
  offeredFields, openNumberProblem, prepareRows, readingsOf, targetsOfMapping, withPrecision,
} from './columns.ts';
import type { NewColumn, Target } from './columns.ts';
import { ExistingColumns } from './ExistingColumns.tsx';
import { FilePicker } from './FilePicker.tsx';
import { ImportProgress } from './ImportProgress.tsx';
import { NewColumns } from './NewColumns.tsx';
import { Preview } from './Preview.tsx';
import { existingShown, newShown, previewOf } from './previewOf.ts';
import { MAX_ROWS, parseInPieces } from './parsePieces.ts';
import { contentProblem, decodeFile, fileSizeProblem, readFileBytes, separatorOf } from './readFile.ts';
import { Report, ReportActions } from './Report.tsx';
import { SEPARATOR_NAMES } from './separatorNames.ts';
import { useImportRun } from './useImportRun.ts';
import { useWritings } from './useWritings.ts';
import styles from './ImportDialog.module.css';

interface Loaded { fileName: string; text: string; note: string | null }

/** What the report of an import has to know about a field that is there. */
const lookOf = (field: FieldDescription | undefined): Pick<Target, 'type' | 'choices' | 'timeZone'> => ({
  type: field?.type, choices: field?.type === 'singleSelect' ? field.options.options.map(({ name }) => name) : undefined, timeZone: field?.type === 'dateTime' ? field.options.timeZone ?? undefined : undefined,
});

/** Import a CSV file into a new table or into the table of `tableId`. */
export function ImportDialog({ base, tableId, onClose }: { base: BaseDescription; tableId: Id<'table'> | null; onClose: () => void }) {
  const run = useImportRun();
  const existing = tableId === null ? null : base.tables.find((one) => one.id === tableId) ?? null;
  const [file, setFile] = useState<Loaded | null>(null);
  const [rows, setRows] = useState<string[][] | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [busyRead, setBusyRead] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [separator, setSeparator] = useState<Separator>(',');
  const [hasHeader, setHasHeader] = useState(true);
  const [tableName, setTableName] = useState('');
  const [newColumns, setNewColumns] = useState<NewColumn[] | null>(null);
  const [mapping, setMapping] = useState<(Id<'field'> | null)[] | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const turn = useRef(0);
  useEffect(() => () => { turn.current += 1; }, []);

  const applyConfig = (nextRows: string[][], header: boolean, next: Separator): void => {
    const width = nextRows[0]?.length ?? 0;
    const names = uniqueColumnNames(header ? (nextRows[0] ?? []) : null, width);
    const data = header ? nextRows.slice(1) : nextRows;
    setNewColumns(defaultNewColumns(data, names, readingsOf(data, width, next)));
    setMapping(defaultMapping(names, existing?.fields ?? []));
  };

  const parseWith = async (text: string, next: Separator, header: boolean): Promise<void> => {
    const mine = ++turn.current;
    setBusyRead(true);
    setRows(null);
    setNotes([]);
    forget();
    setFileError(null);
    setNewColumns(null);
    setMapping(null);
    const result = await parseInPieces(text, next, { stillWanted: () => turn.current === mine });
    if (mine !== turn.current || result.cancelled) return;
    setBusyRead(false);
    if (result.tooMany) {
      setFileError(t('The file has more than {most} rows. Choose a smaller file.', { most: MAX_ROWS }));
      return;
    }
    if (result.rows.length === 0) {
      setFileError(t('The file has no rows to import. Choose another file.'));
      return;
    }
    setRows(result.rows);
    setNotes(result.notes);
    applyConfig(result.rows, header, next);
  };

  const chooseFile = (picked: File): void => {
    const problem = fileSizeProblem(picked);
    const mine = ++turn.current;
    setConfirmClose(false);
    setFileError(problem);
    setRows(null);
    setNotes([]);
    setNewColumns(null);
    setMapping(null);
    setFile(null);
    if (problem) {
      setBusyRead(false);
      return;
    }
    setBusyRead(true);
    void (async () => {
      let bytes: Uint8Array;
      try {
        bytes = await readFileBytes(picked);
      } catch (error) {
        if (mine === turn.current) {
          setBusyRead(false);
          setFileError(messageOf(error));
        }
        return;
      }
      if (mine !== turn.current) return;
      const wrongKind = contentProblem(bytes, picked.name);
      if (wrongKind) {
        setBusyRead(false);
        setFileError(wrongKind);
        return;
      }
      const decoded = decodeFile(bytes);
      const found = separatorOf(decoded.text);
      setFile({ fileName: picked.name, text: decoded.text, note: decoded.note });
      setSeparator(found);
      setTableName(tableNameFromFile(picked.name));
      await parseWith(decoded.text, found, hasHeader);
    })();
  };

  const changeSeparator = (next: Separator): void => {
    setSeparator(next);
    if (file) void parseWith(file.text, next, hasHeader);
  };

  const changeHeader = (next: boolean): void => {
    setHasHeader(next);
    if (rows) applyConfig(rows, next, separator);
  };

  const prepared = useMemo(() => (rows ? prepareRows(rows, hasHeader) : null), [rows, hasHeader]);
  const columnNames = useMemo(
    () => (rows ? uniqueColumnNames(hasHeader ? (rows[0] ?? []) : null, rows[0]?.length ?? 0) : []),
    [rows, hasHeader],
  );
  const { writings, asked, forget } = useWritings(prepared?.rows ?? null, prepared?.width ?? 0, separator);
  const taken = useMemo(() => (newColumns ?? []).filter(({ include }) => include), [newColumns]);
  const fieldOf = (id: Id<'field'> | null | undefined) => existing?.fields.find((field) => field.id === id);
  const isOpen = (column: number): boolean => asked.signs.of(column)?.decimal === null;
  const problem = tableId === null
    ? (newColumns ? newTableProblem(tableName, newColumns) ?? openNumberProblem(taken, isOpen) : t('Choose a file first.'))
    : (!existing ? t('This table is not there any more. Close this window and open the table again.')
      : offeredFields(existing.fields).length === 0 ? t('This table has no field that you can change. Choose another table.')
        : mapping ? mappingProblem(mapping) ?? openNumberProblem(columnNames.map((name, source) => ({ source, name, type: fieldOf(mapping[source])?.type })), isOpen) : t('Choose a file first.'));

  const preview = useMemo(() => (prepared ? previewOf(prepared.rows, tableId === null ? newShown(taken) : existingShown(mapping ?? [], existing?.fields ?? []), writings)
    : { headings: [], types: [], options: [], rows: [] }), [prepared, tableId, taken, mapping, existing, writings]);

  const importing = run.state.kind === 'creating' || run.state.kind === 'running' || run.state.kind === 'paused';
  const showConfirm = confirmClose && importing;
  const submit = (): void => {
    if (!prepared || problem !== null || run.state.kind !== 'idle') return;
    if (tableId === null) {
      if (!newColumns) return;
      run.start({
        baseId: base.id, timeZone: base.timeZone, tableId: null,
        newTable: { name: tableName.trim(), fields: newTableFields(withPrecision(taken, prepared.rows, writings)), targets: taken.map(({ source, type }) => ({ column: source, type, writing: writings[source] })) },
        rows: prepared.rows, before: prepared.leftOut,
      });
    } else if (mapping) {
      const targets = targetsOfMapping(mapping).map((one) => ({ ...one, ...lookOf(existing?.fields.find(({ id }) => id === one.fieldId)), writing: writings[one.column] }));
      run.start({ baseId: base.id, timeZone: base.timeZone, tableId, targets, rows: prepared.rows, before: prepared.leftOut });
    }
  };
  const requestClose = (): void => {
    if (importing) { setConfirmClose(true); return; }
    turn.current += 1;
    onClose();
  };
  const closeNow = (): void => {
    run.stop();
    turn.current += 1;
    onClose();
  };

  if (tableId !== null && !existing) {
    return (
      <Dialog title={t('Import from a CSV file')} onClose={onClose} actions={<Button onClick={onClose}>{t('Close')}</Button>}>
        <p>{t('This table is not there any more. Close this window and open the table again.')}</p>
      </Dialog>
    );
  }

  const reporting = run.state.kind === 'report' && !showConfirm;
  const actions = showConfirm ? (
    <><Button onClick={() => { setConfirmClose(false); }}>{t('Keep importing')}</Button><Button look="danger" onClick={closeNow}>{t('Stop and close')}</Button></>
  ) : reporting ? (
    <ReportActions baseId={base.id} madeTable={tableId === null && run.state.kind === 'report' ? run.state.tableId : null} onClose={requestClose} />
  ) : importing ? (
    <Button onClick={requestClose}>{t('Close')}</Button>
  ) : rows && prepared && run.state.kind === 'idle' ? (
    <>
      <Button onClick={requestClose}>{t('Cancel')}</Button>
      <Button look="main" type="submit" disabled={problem !== null} aria-describedby={problem ? 'import-problem' : undefined}>{t('Import')}</Button>
    </>
  ) : <Button onClick={requestClose}>{t('Cancel')}</Button>;

  return (
    <Dialog title={showConfirm ? t('Close the import?') : t('Import from a CSV file')} onClose={requestClose} onSubmit={submit} actions={actions} size="l">
      {showConfirm ? (
        <>
          <p>{t('Records that are already imported stay in the table.')}</p>
          <p>{t('Stop importing and close the window?')}</p>
        </>
      ) : run.state.kind === 'report' ? (
        <Report result={run.state.result} changed={run.state.changed} columnNames={columnNames} baseName={tableId === null ? tableName : existing?.name ?? 'import'} isNewTable={tableId === null} />
      ) : importing && (run.state.kind === 'running' || run.state.kind === 'paused') ? (
        <ImportProgress
          progress={run.state.progress}
          pause={run.state.kind === 'paused' ? { message: run.state.message } : null}
          stopping={run.state.kind === 'running' && run.state.stopping}
          onRetry={run.retry}
          onStop={run.stop}
        />
      ) : importing ? (
        <Loading what={t('Creating the table')} />
      ) : (
        <>
          <p className={styles['intro']}>
            {tableId === null ? t('Import a CSV file into a new table in {base}.', { base: base.name }) : t('Import a CSV file into {table}.', { table: existing?.name ?? '' })}
          </p>
          <FilePicker
            label={file ? t('Choose another CSV file') : t('Choose a CSV file')}
            onFiles={([picked]) => { if (picked) chooseFile(picked); }}
            disabled={busyRead}
            hint={t('Up to 50 MB and {most} rows. You can also drop the file here.', { most: MAX_ROWS })}
          />
          {file && <p className={styles['file']}>{t('File: {name}', { name: file.fileName })}</p>}
          {[...(file?.note ? [file.note] : []), ...notes].map((note) => <p key={note} role="status" className={styles['note']}>{note}</p>)}
          {fileError && <p role="alert" className={styles['problem']}>{fileError}</p>}
          {busyRead && <Loading what={t('Reading the file')} />}
          {file && rows && prepared && (
            <>
              <div className={styles['controls']}>
                <label className={styles['control']}>
                  <span>{t('Separator')}</span>
                  <Select<Separator>
                    label={t('Separator')}
                    value={separator}
                    options={SEPARATOR_NAMES}
                    onChange={changeSeparator}
                  />
                </label>
                <label className={styles['check']}>
                  <input type="checkbox" checked={hasHeader} onChange={({ target }) => { changeHeader(target.checked); }} />
                  <span>{t('First row has column names')}</span>
                </label>
              </div>
              <p className={styles['hint']}>{t('Rows to import: {count}.', { count: prepared.rows.length })}</p>
              {tableId === null && newColumns ? (
                <>
                  <TextField label={t('Table name')} value={tableName} maxLength={255} onChange={setTableName} />
                  <h3>{t('Columns')}</h3>
                  <NewColumns columns={newColumns} asked={asked} onChange={(next) => { setNewColumns(next); }} />
                </>
              ) : existing && mapping ? (
                <>
                  <h3>{t('Columns')}</h3>
                  <ExistingColumns columns={columnNames} mapping={mapping} offered={offeredFields(existing.fields)} asked={asked} onChange={setMapping} />
                </>
              ) : null}
              {prepared.short > 0 && (
                <p className={styles['hint']}>{tCount(prepared.short, '{count} row has fewer values than the columns. Missing values stay empty.', '{count} rows have fewer values than the columns. Missing values stay empty.')}</p>
              )}
              {prepared.long > 0 && (
                <p className={styles['hint']}>{tCount(prepared.long, '{count} row has more values than the columns and is left out.', '{count} rows have more values than the columns and are left out.')}</p>
              )}
              {existing && <SnapshotFirst base={base} name={t('Before an import into {table}', { table: existing.name })} />}
              {problem && <p id="import-problem" className={styles['problem']}>{problem}</p>}
              {run.failure && <p role="alert" className={styles['problem']}>{run.failure}</p>}
              <h3>{t('Preview')}</h3>
              <Preview headings={preview.headings} types={preview.types} options={preview.options} rows={preview.rows} />
            </>
          )}
        </>
      )}
    </Dialog>
  );
}
