import { t, tCount } from '@sharetable/shared';
import type { BaseDescription, FieldDescription } from '@sharetable/shared';
import { messageOf } from '../api/ApiError.ts';
import { CellView } from '../fields/CellView.tsx';
import { guess } from '../fields/guess.ts';
import { lookOf } from '../fields/look.ts';
import { Button } from '../parts/Button.tsx';
import { tell } from '../parts/Toasts.tsx';
import { useStore } from '../state/store.ts';
import { dropConflict, dropUnsaved, saveAgain, unsettled } from '../table/unsettled.ts';
import type { Unsaved } from '../table/unsettled.ts';
import { ConflictDialog } from './ConflictDialog.tsx';
import styles from './Notices.module.css';

/** What waits for this person, whatever is on the screen by now: values that could not be saved, and cells that somebody else changed at the same time, one after the other. */
export function Unsettled() {
  const { conflicts: [conflict], unsaved } = useStore(unsettled);
  return (
    <>
      {unsaved.length > 0 && (
        <div role="alert" className={styles['notice']}>
          <p><strong>{tCount(unsaved.length, 'One value is not saved yet.', '{count} values are not saved yet.')}</strong> {messageOf(unsaved.at(-1)?.error)}</p>
          <Button look="quiet" onClick={() => { tell(saveAgain()); }}>{t('Try again')}</Button>
          <ul>{unsaved.map((one) => <Waiting key={one.key} one={one} />)}</ul>
        </div>
      )}
      {conflict && <ConflictDialog key={conflict.id} conflict={conflict} onClose={() => { dropConflict(conflict); }} />}
    </>
  );
}
function Waiting({ one: { key, label, base, tableId, fieldId, edit } }: { one: Unsaved }) {
  const table = base?.tables.find(({ id }) => id === tableId);
  const field = table?.fields.find(({ id }) => id === fieldId);
  return (
    <li>
      <span>{table && `${table.name}, `}{label}</span>
      <blockquote><Value value={edit.fields[fieldId]} field={field} base={base} /></blockquote>
      <Button look="quiet" onClick={() => { dropUnsaved([key]); }}>{t('Discard')}</Button>
    </li>
  );
}
function Value({ value, field, base }: { value: unknown; field: FieldDescription | undefined; base: BaseDescription | null }) {
  const known = field && guess(field, value);
  if (value === null) return t('Empty');
  // Text as it was typed, with every line, so that it can be copied from here.
  return field && base && known !== undefined && typeof value !== 'string' ? <CellView value={known} look={lookOf(field, base)} size="full" /> : String(value);
}
