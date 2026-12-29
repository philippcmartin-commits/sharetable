import { useState } from 'react';
import { t } from '@toastable/shared';
import type { Id, InterfaceNavigation, InterfaceSummary } from '@toastable/shared';
import { call } from '../../../api/call.ts';
import { LookEditor } from '../../../looks/LookEditor.tsx';
import { LookSample } from '../../../looks/LookSample.tsx';
import { Button } from '../../../parts/Button.tsx';
import { Dialog } from '../../../parts/Dialog.tsx';
import { FormError } from '../../../parts/FormError.tsx';
import { Select } from '../../../parts/Select.tsx';
import { useSubmit } from '../../../parts/useSubmit.ts';
import { loadInterfaces } from '../../../state/interfaces.ts';
import { useWorkspaces } from '../../../state/places.ts';
import { Setting } from '../../../structure/settings/Setting.tsx';

const NAVIGATIONS: readonly (readonly [InterfaceNavigation | 'usual', string])[] = [
  ['usual', t('As usual: at the side in the app, on top by link')], ['side', t('At the side')], ['top', t('On top, as tabs')], ['hidden', t('Hidden|the list of pages')],
];
/** Colours and pictures of an interface, and where the list of its pages stands. Both are there for everybody at once, like its name. */
export function LookOfInterface({ baseId, inside, onClose }: { baseId: Id<'base'>; inside: InterfaceSummary; onClose: () => void }) {
  const [look, setLook] = useState(inside.look ?? {});
  const [navigation, setNavigation] = useState<InterfaceNavigation | 'usual'>(inside.navigation ?? 'usual');
  const { data } = useWorkspaces();
  const ofBase = data?.flatMap(({ bases }) => bases).find(({ id }) => id === baseId)?.look;
  const { busy, submit, error } = useSubmit(async () => {
    await call('updateInterface', { params: { baseId, interfaceId: inside.id }, body: { look: Object.keys(look).length > 0 ? look : null, navigation: navigation === 'usual' ? null : navigation } });
    await loadInterfaces();
    onClose();
  });
  return (
    <Dialog title={t('Look and navigation')} size="l" onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy}>{t('Save')}</Button></>}>
      <Setting label={t('List of the pages')} hint={navigation === 'hidden' ? t('Only links on the pages lead from one to another. Whoever builds here still sees the list.') : t('With only one page there is no list by link.')}>
        <Select label={t('List of the pages')} value={navigation} options={NAVIGATIONS} onChange={setNavigation} />
      </Setting>
      <LookSample kind="interface" baseId={baseId} look={look} name={inside.name} />
      <LookEditor kind="interface" baseId={baseId} place={inside.id} look={look} ofBase={ofBase} onChange={setLook} />
      <p>{t('Everybody sees it as soon as it is saved, also by link.')}</p>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
