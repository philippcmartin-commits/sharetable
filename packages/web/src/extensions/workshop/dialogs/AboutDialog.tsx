import { useState } from 'react';
import { t } from '@sharetable/shared';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { FormError } from '../../../parts/FormError.tsx';
import { TextField } from '../../../parts/TextField.tsx';
import { useSubmit } from '../../../parts/useSubmit.ts';

/** What people read who choose an extension. */
export function AboutDialog({ name: oldName, description: oldDescription, onSave, onClose }: { name: string; description: string; onSave: (about: { name: string; description: string }) => Promise<unknown>; onClose: () => void }) {
  const [name, setName] = useState(oldName);
  const [description, setDescription] = useState(oldDescription);
  const { busy, submit, error } = useSubmit(async () => { if (!name.trim()) return; await onSave({ name: name.trim(), description: description.trim() }); onClose(); });
  return (
    <Dialog title={t('Name and description')} onClose={onClose} onSubmit={submit} actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!name.trim()}>{t('Save')}</Button></>}>
      <TextField label={t('Name')} value={name} maxLength={255} autoComplete="off" onChange={setName} />
      <TextField label={t('Description')} value={description} maxLength={5000} autoComplete="off" hint={t('For whoever chooses an extension: what it is good for.')} onChange={setDescription} />
      <FormError>{error}</FormError>
    </Dialog>
  );
}
