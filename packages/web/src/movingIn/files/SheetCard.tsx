import { useDeferredValue, useMemo } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { Encoding, ImportFileChange, Separator } from '@sharetable/shared';
import { NewColumns } from '../../importing/NewColumns.tsx';
import { newShown, previewOf } from '../../importing/previewOf.ts';
import { Preview } from '../../importing/Preview.tsx';
import { SEPARATOR_NAMES } from '../../importing/separatorNames.ts';
import type { Asked } from '../../importing/useWritings.ts';
import { Button } from '../../parts/Button.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { Select } from '../../parts/Select.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { Check, Setting } from '../../structure/settings/Setting.tsx';
import { editsOf, previewColumns, writingsIn } from './sheets.ts';
import type { FileChanges, Sheet } from './sheets.ts';
import { useRead } from './useRead.ts';
import styles from './Files.module.css';

const ENCODING_NAMES = [['utf8', t('UTF-8, the usual one')], ['windows1252', t('Windows, Western Europe')], ['utf16le', 'UTF-16'], ['utf16be', t('UTF-16, big end first')]] as const satisfies readonly (readonly [Encoding, string])[];
interface Props {
  sheet: Sheet; isOpen: boolean; problem: string | null; /** The tables that columns lead to, by their number. */ linked: Readonly<Record<number, string>>;
  onOpen: (isOpen: boolean) => void; onChange: (changes: FileChanges) => void; onRead: (change: ImportFileChange) => Promise<void>; onRemove: () => Promise<void>;
}

/** One file and the table that it becomes. What is closed isn't drawn, because it can have 500 columns. */
export function SheetCard(props: Props) {
  const { sheet: { file, table, columns }, isOpen, problem, onOpen, onRemove } = props;
  const removal = useSubmit(onRemove);
  const taken = columns.filter(({ include }) => include).length;
  const some = taken === columns.length ? tCount(taken, '{count} column', '{count} columns') : tCount(columns.length, '{taken} of {count} column', '{taken} of {count} columns', { taken });
  return (
    <li>
      <div className={styles['head']}>
        <div>
          <h4>{table.trim() || t('Without a name')}</h4>
          <p className={styles['small']}>{file.filename} · {tCount(file.rows, '{count} row', '{count} rows')} · {some}</p>
          {problem && <p className={styles['wrong']}>{problem}</p>}
          {file.notes.map((note) => <p key={note} className={styles['note']}>{note}</p>)}
        </div>
        <div className={styles['buttons']}>
          <Button aria-expanded={isOpen} aria-label={isOpen ? t('Close {name}', { name: file.filename }) : t('Check {name}', { name: file.filename })} onClick={() => { onOpen(!isOpen); }}>{isOpen ? t('Close') : t('Check|verb')}</Button>
          <Button look="quiet" aria-label={t('Leave out {name}', { name: file.filename })} busy={removal.busy} onClick={removal.submit}>{t('Leave out')}</Button>
        </div>
      </div>
      <FormError>{removal.error}</FormError>
      {isOpen && <Inside {...props} />}
    </li>
  );
}

function Inside({ sheet, linked, onChange, onRead }: Props) {
  const { file, table, columns, changes } = sheet;
  const read = useRead(onRead);
  const { encoding = file.encoding, separator = file.separator, hasHeader = file.hasHeader } = read.wanted ?? {};
  const isReading = read.wanted !== null;
  // What nobody has answered yet is asked below, once for all files.
  const asked: Asked = {
    orders: {
      of: (column) => (file.columns[column]?.isDayUnclear ? changes.days[column] ?? null : null),
      choose: (column, dayFirst) => { onChange({ ...changes, days: { ...changes.days, [column]: dayFirst } }); },
    },
    signs: {
      of: (column) => { const [open, decimal] = [file.columns[column]?.openNumber, changes.decimals[column]]; return open && decimal ? { example: open.example, decimal } : null; },
      choose: (column, decimal) => { onChange({ ...changes, decimals: { ...changes.decimals, [column]: decimal } }); },
    },
  };
  return (
    <>
      <TextField label={t('Name of the table')} value={table} onChange={(next) => { onChange({ ...changes, table: next }); }} maxLength={255} autoComplete="off" />
      <div className={styles['how']}>
        <Setting label={t('Between two values')}><Select<Separator> label={t('Between two values')} value={separator} disabled={isReading} options={SEPARATOR_NAMES} onChange={(next) => { read.run({ separator: next }); }} /></Setting>
        <Setting label={t('Letters are written as')}><Select<Encoding> label={t('Letters are written as')} value={encoding} disabled={isReading} options={ENCODING_NAMES} onChange={(next) => { read.run({ encoding: next }); }} /></Setting>
        <Check checked={hasHeader} disabled={isReading} onChange={(next) => { read.run({ hasHeader: next }); }}>{t('The first row has the names of the columns')}</Check>
      </div>
      {isReading && <p role="status">{t('Reading the file again.')}</p>}
      <FormError>{read.error}</FormError>
      <div className={styles['columns']}>
        <NewColumns columns={columns} asked={asked} linkOf={(source) => linked[source] ?? null} onChange={(next) => { onChange({ ...changes, columns: editsOf(file, next) }); }} />
      </div>
      <Shown sheet={sheet} />
    </>
  );
}
/** Follows a moment later, so that writing a name stays quick. */
function Shown({ sheet }: { sheet: Sheet }) {
  const late = useDeferredValue(sheet);
  return useMemo(() => {
    const rows = late.file.preview.map((values, index) => ({ index, values }));
    return <Preview {...previewOf(rows, newShown(previewColumns(late)), writingsIn(late))} />;
  }, [late]);
}
