import { t } from '@sharetable/shared';
import type { FieldDescription, Id } from '@sharetable/shared';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { Dependencies } from './Dependencies.tsx';

/** Over the dialog that changes or deletes the field. Its lines open in a new tab, so nothing that was entered is lost. */
export const DependenciesDialog = ({ baseId, field, onClose }: { baseId: Id<'base'>; field: FieldDescription; onClose: () => void }) => (
  <Dialog title={t('Dependencies of "{name}"', { name: field.name })} size="l" onClose={onClose} actions={<Button autoFocus onClick={onClose}>{t('Back')}</Button>}><Dependencies baseId={baseId} fieldId={field.id} inNewTab /></Dialog>
);
