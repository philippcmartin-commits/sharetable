import { list, t, tCount } from '@sharetable/shared';
import type { ReadCell } from '@sharetable/shared';
import { CellView } from '../fields/CellView.tsx';
import { guess } from '../fields/guess.ts';
import { lookOf } from '../fields/look.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { tell } from '../parts/Toasts.tsx';
import type { Conflict } from '../table/unsettled.ts';
import styles from './ConflictDialog.module.css';

/** Someone else has changed the same cell. Both values side by side, and nothing is lost before the person has chosen. */
export function ConflictDialog({ conflict: { edit, theirs, saveMine, base, tableId }, onClose }: { conflict: Conflict; onClose: () => void }) {
  const table = base?.tables.find(({ id }) => id === tableId);
  const fields = table?.fields.filter(({ id }) => id in edit.fields) ?? [];
  return (
    <Dialog title={t('Someone else was faster')} onClose={onClose} onSubmit={() => { onClose(); tell(saveMine()); }}
      actions={<><Button onClick={onClose}>{t('Keep theirs')}</Button><Button look="main" type="submit">{t('Save mine')}</Button></>}>
      <p>{table && fields.length > 0
        ? tCount(fields.length, '{fields} in {table} was changed while you were editing.', '{fields} in {table} were changed while you were editing.', { fields: list(fields.map(({ name }) => name)), table: table.name })
        : table ? t('A cell in {table} was changed while you were editing.', { table: table.name }) : t('A cell was changed while you were editing.')}</p>
      {base && fields.map((field) => {
        const look = lookOf(field, base);
        const mine = guess(field, edit.fields[field.id]);
        return (
          <dl key={field.id} className={styles['both']}>
            <div><dt>{t('Theirs')}</dt><dd>{theirs ? <CellView value={theirs.fields[field.id] as ReadCell | undefined} look={look} size="full" /> : t('The record is gone or out of sight.')}</dd></div>
            <div><dt>{t('Mine')}</dt><dd>{mine === undefined ? String(edit.fields[field.id]) : <CellView value={mine} look={look} size="full" />}</dd></div>
          </dl>
        );
      })}
    </Dialog>
  );
}
