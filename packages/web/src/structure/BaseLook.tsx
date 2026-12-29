import { useState } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription } from '@toastable/shared';
import { call } from '../api/call.ts';
import { LookEditor } from '../looks/LookEditor.tsx';
import { LookSample } from '../looks/LookSample.tsx';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { FormError } from '../parts/FormError.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { loadBase, loadWorkspaces } from '../state/places.ts';

/** Colour, drawing and logo of a base. */
export default function BaseLook({ base, onClose }: { base: BaseDescription; onClose: () => void }) {
  const [look, setLook] = useState(base.look ?? {});
  const { busy, submit, error } = useSubmit(async () => {
    await call('updateBase', { params: { baseId: base.id }, body: { look: Object.keys(look).length > 0 ? look : null } });
    await Promise.all([loadBase(), loadWorkspaces()]);
    onClose();
  });
  return (
    <Dialog title={t('Colour and logo of “{name}”', { name: base.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy}>{t('Save')}</Button></>}>
      <p>{t('They stand where the base is listed and at the top of the sidebar. Forms and interfaces can take them over.')}</p>
      <LookSample kind="base" baseId={base.id} look={look} name={base.name} />
      <LookEditor kind="base" baseId={base.id} place={base.id} look={look} onChange={setLook} />
      <FormError>{error}</FormError>
    </Dialog>
  );
}
