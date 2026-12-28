import { t } from '@sharetable/shared';
import type { BaseDescription, TableDescription, ViewDescription } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { FormError } from '../parts/FormError.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { removeView } from './actions.ts';
import { Uses } from './Uses.tsx';

/** Only for a view that something needs. Any other goes to the trash at once, with "Undo". */
export function DeleteView({ base, table, view, warnings, onClose }: { base: BaseDescription; table: TableDescription; view: ViewDescription; warnings: readonly string[]; onClose: () => void }) {
  const { busy, submit, error } = useSubmit(async () => { await removeView(base.id, table, view); onClose(); });
  return (
    <Dialog title={t('Delete the view "{name}"', { name: view.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button autoFocus onClick={onClose}>{t('Cancel')}</Button><Button look="danger" type="submit" busy={busy}>{t('Delete view')}</Button></>}>
      <p>{t('The view goes to the trash of this base. Its records stay.')}</p>
      <Uses warnings={warnings} />
      <FormError>{error}</FormError>
    </Dialog>
  );
}
