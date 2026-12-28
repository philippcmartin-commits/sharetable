import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { Id, InterfaceSummary } from '@sharetable/shared';
import { call } from '../../../api/call.ts';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { FormError } from '../../../parts/FormError.tsx';
import { TextField } from '../../../parts/TextField.tsx';
import { tell } from '../../../parts/Toasts.tsx';
import { useSubmit } from '../../../parts/useSubmit.ts';
import { loadInterfaces } from '../../../state/interfaces.ts';
import { Text } from '../settings/AboutGroup.tsx';
import { PictureChoice } from './PictureChoice.tsx';
import { removeInterface } from './pageActions.ts';

/** Name, picture and description of an interface, and the end of it. */
export function AboutInterface({ baseId, inside, onClose }: { baseId: Id<'base'>; inside: InterfaceSummary; onClose: () => void }) {
  const [name, setName] = useState(inside.name);
  const [description, setDescription] = useState(inside.description);
  const [picture, setPicture] = useState(inside.picture);
  const { busy, submit, error } = useSubmit(async () => {
    await call('updateInterface', { params: { baseId, interfaceId: inside.id }, body: { name: name.trim(), description, picture } });
    await loadInterfaces();
    onClose();
  });
  return (
    <Dialog title={t('Name, picture and description')} onClose={onClose} onSubmit={submit}
      actions={<><Button look="quiet" icon="trash" onClick={() => { onClose(); tell(removeInterface(baseId, inside)); }}>{t('Delete the interface')}</Button><Button
        onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!name.trim()}>{t('Save')}</Button></>}>
      <TextField label={t('Name')} value={name} onChange={setName} required maxLength={255} autoComplete="off" />
      <PictureChoice picture={picture} onChange={setPicture} />
      <Text label={t('Description')} value={description} most={5000} hint={t('Stands where people choose between several interfaces.')} onChange={setDescription} />
      <FormError>{error}</FormError>
    </Dialog>
  );
}
