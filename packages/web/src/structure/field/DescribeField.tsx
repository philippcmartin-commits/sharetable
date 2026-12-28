import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { FieldDescription } from '@sharetable/shared';
import { FormError } from '../../parts/FormError.tsx';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { Labelled } from '../../parts/TextField.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { loadBase } from '../../state/places.ts';
import styles from '../Structure.module.css';
import type { Around } from './fieldDraft.ts';

/** Only the description, without the rest of the field. */
export function DescribeField({ base, table, field, onClose }: Around & { field: FieldDescription; onClose: () => void }) {
  const [description, setDescription] = useState(field.description);
  const { busy, submit, error } = useSubmit(async () => {
    if (description !== field.description) {
      await call('updateField', { params: { baseId: base.id, tableId: table.id, fieldId: field.id }, body: { field: { description } } });
      await loadBase();
    }
    onClose();
  });
  return (
    <Dialog title={t('Description of "{name}"', { name: field.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy}>{t('Save')}</Button></>}>
      <Labelled label={t('Description')} hint={t('Shown to everyone when the pointer rests on the name.')}>
        {(ids) => <textarea {...ids} className={styles['text']} rows={4} autoFocus maxLength={5000} value={description} onChange={({ target }) => { setDescription(target.value); }} />}
      </Labelled>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
