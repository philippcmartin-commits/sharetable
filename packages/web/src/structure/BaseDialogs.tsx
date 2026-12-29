import { useState } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription } from '@toastable/shared';
import { FormError } from '../parts/FormError.tsx';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { TextField } from '../parts/TextField.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { loadBase, loadWorkspaces } from '../state/places.ts';
import { removeBase } from './actions.ts';
import { FollowingZone } from './FollowingZone.tsx';
import { Setting } from './settings/Setting.tsx';
import { TimeZonePicker } from './settings/TimeZonePicker.tsx';

interface Props { base: BaseDescription; onClose: () => void }
export function BaseSettings({ base, onClose }: Props) {
  const [name, setName] = useState(base.name);
  const [timeZone, setTimeZone] = useState(base.timeZone);
  const { busy, submit, error } = useSubmit(async () => {
    const changes = { ...(name.trim() === base.name ? {} : { name: name.trim() }), ...(timeZone === base.timeZone ? {} : { timeZone }) };
    if (Object.keys(changes).length > 0) { await call('updateBase', { params: { baseId: base.id }, body: changes }); await Promise.all([loadBase(), loadWorkspaces()]); }
    onClose();
  });
  return (
    <Dialog title={t('Change "{name}"', { name: base.name })} onClose={onClose} onSubmit={submit} actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy}
      disabled={!name.trim()}>{t('Save')}</Button></>}>
      <TextField label={t('Name')} value={name} required autoFocus maxLength={255} autoComplete="off" onChange={setName} />
      <Setting label={t('Time zone')} plain hint={t('Decides which day a moment belongs to. Fields and formulas with a zone of their own keep it.')}>
        <TimeZonePicker value={timeZone} onChange={(zone) => { if (zone) setTimeZone(zone); }} />
      </Setting>
      <FollowingZone base={base} timeZone={timeZone} />
      <FormError>{error}</FormError>
    </Dialog>
  );
}
/** The name has to be typed, because everyone loses sight of everything in it at once. */
export function DeleteBase({ base, onClose }: Props) {
  const [typed, setTyped] = useState('');
  const isSame = typed.trim() === base.name.trim();
  const { busy, submit, error } = useSubmit(async () => { if (!isSame) return; await removeBase(base); onClose(); });
  return (
    <Dialog title={t('Move the base "{name}" to the trash?', { name: base.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="danger" type="submit" busy={busy} disabled={!isSame}>{t('Move to trash')}</Button></>}>
      <p>{t('Everything in it goes to the trash, for everyone who uses it. Whoever manages access can restore it for a while.')}</p>
      <TextField label={t('Type "{name}" to confirm', { name: base.name })} value={typed} autoFocus autoComplete="off" onChange={setTyped} />
      <FormError>{error}</FormError>
    </Dialog>
  );
}
