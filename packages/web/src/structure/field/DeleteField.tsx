import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { FieldDescription, Id } from '@sharetable/shared';
import { DependenciesDialog } from '../../dependencies/DependenciesDialog.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { removeField } from '../actions.ts';
import { Uses, useUses } from '../Uses.tsx';
import styles from '../Structure.module.css';
import { dependentsOf } from './dependents.ts';
import type { Around } from './fieldDraft.ts';

/** Asks first, and says what uses the field. */
export function DeleteField({ base, field, onSaved, onClose }: Around & { field: FieldDescription; onSaved?: ((id: Id<'field'>) => void) | undefined; onClose: () => void }) {
  const { other } = dependentsOf(base, field);
  const { warnings, isKnown } = useUses(base.id, field.id);
  const { busy, submit, error } = useSubmit(async () => { await removeField(base.id, field); onSaved?.(field.id); onClose(); });
  const [asksMore, setAsksMore] = useState(false);
  return (<>
    <Dialog title={t('Delete "{name}"', { name: field.name })} onClose={onClose} onSubmit={submit} actions={<><Button autoFocus onClick={onClose}>{t('Cancel')}</Button><Button look="danger" type="submit"
      busy={busy} disabled={!isKnown}>{t('Delete field')}</Button></>}>
      <p>{t('The field and its values go to the trash of this base. From there you can restore them for a while.')}</p>
      {other && <p>{t('The field "{name}" in {table} is the other side of this link and goes with it.', { name: other.name, table: other.table })}</p>}
      <Uses warnings={warnings} />
      {isKnown && warnings.length === 0 && <p className={styles['soft']}>{t('Nothing that you can see uses it.')}</p>}
      <div><Button icon="branch" onClick={() => { setAsksMore(true); }}>{t('Show dependencies')}</Button></div>
      <FormError>{error}</FormError>
    </Dialog>
    {asksMore && <DependenciesDialog baseId={base.id} field={field} onClose={() => { setAsksMore(false); }} />}
  </>);
}
