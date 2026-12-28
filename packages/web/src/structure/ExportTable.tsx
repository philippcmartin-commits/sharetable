import { useEffect, useRef, useState } from 'react';
import { locale, speech, t, tCount } from '@sharetable/shared';
import type { BaseDescription, ExportSeparator, ExportState, TableDescription, ViewDescription } from '@sharetable/shared';
import { addressOf } from '../api/call.ts';
import { sizeText } from '../files/fileKinds.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Select } from '../parts/Select.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { Check, Setting } from './settings/Setting.tsx';
import { writeExport } from './writeExport.ts';
import styles from './Structure.module.css';

const SEPARATORS = [[',', t('Comma')], [';', t('Semicolon')]] as const satisfies readonly (readonly [ExportSeparator, string])[];
/** What Excel expects where this language is spoken. */
const fittingSeparator = (): ExportSeparator => (speech().language === 'en' ? ',' : ';');

/** The records of a table, or of one view, as a CSV file. The server writes it, so it holds exactly what this person may see. */
export function ExportTable({ base, table, view, onClose }: { base: BaseDescription; table: TableDescription; view: ViewDescription | null; onClose: () => void }) {
  const [markFormulas, setMarkFormulas] = useState(true);
  const [separator, setSeparator] = useState(fittingSeparator);
  const [numbers, setNumbers] = useState<'plain' | 'shown'>('plain');
  const [file, setFile] = useState<ExportState | null>(null);
  const isOpen = useRef(true);
  useEffect(() => { isOpen.current = true; return () => { isOpen.current = false; }; }, []);
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => { if (file) { link.current?.focus(); link.current?.click(); } }, [file]);
  const { busy, submit, error } = useSubmit(async () => {
    setFile(await writeExport({ baseId: base.id, tableId: table.id, viewId: view?.id ?? null, markFormulas, separator, asShown: numbers === 'shown' }, () => isOpen.current));
  });
  if (file) {
    return (
      <Dialog title={t('The file is ready')} onClose={onClose} actions={<Button look="main" onClick={onClose}>{t('Done')}</Button>}>
        <p role="status">{tCount(file.records ?? 0, '1 record, {size}. Your browser saves it now.', '{count} records, {size}. Your browser saves it now.', { size: sizeText(file.size ?? 0) })}</p>
        <p><a ref={link} href={addressOf('readExport', { baseId: base.id, tableId: table.id, exportId: file.id })} download={file.filename}>{t('Download {file}', { file: file.filename })}</a></p>
        <p className={styles['soft']}>{t('The server keeps this file for you until {when}.', { when: new Date(file.expiresAt).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) })}</p>
      </Dialog>
    );
  }
  return (
    <Dialog title={t('Export "{name}"', { name: view?.name ?? table.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy}>{t('Export')}</Button></>}>
      <p>{view ? t('A CSV file with the records and fields that this view shows, in its order, as the view is saved.') : t('A CSV file with all records and fields of this table that you may see.')}
        {' '}{t('Files are named, not included.')}</p>
      <Setting label={t('Between the columns')} hint={t('Excel opens the file with a double click if this fits its region: mostly a semicolon in German and French, a comma in English.')}>
        <Select label={t('Between the columns')} value={separator} options={SEPARATORS} onChange={setSeparator} disabled={busy} />
      </Setting>
      <Setting label={t('Numbers and dates')} hint={numbers === 'shown' ? t('Rounded and with their signs, as in the table, only without separators for thousands. Take this to look at the file in Excel.')
        : t('Numbers have all their digits and a point. Take this to import the file again. Excel can take 12.5 for a date where a comma is usual.')}>
        <Select label={t('Numbers and dates')} value={numbers} options={[['plain', t('As other programs read them')], ['shown', t('As shown here')]]} onChange={setNumbers} disabled={busy} />
      </Setting>
      <Check checked={markFormulas} disabled={busy} onChange={setMarkFormulas} hint={t('A spreadsheet program would run them. They get an apostrophe in front. Leave it on unless another program reads the file.')}>
        {t('Make texts harmless that begin like a formula')}</Check>
      {busy && <p role="status" className={styles['soft']}>{t('The file is being written. A large table takes a minute.')}</p>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
