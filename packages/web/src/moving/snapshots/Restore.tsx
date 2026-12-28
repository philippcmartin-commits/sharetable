import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Id, SnapshotSummary } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { FormError } from '../../parts/FormError.tsx';
import { TextField } from '../../parts/TextField.tsx';
import { useSubmit } from '../../parts/useSubmit.ts';
import { follow } from '../moves.ts';
import { nameForCopy, nameOf } from './snapshotTexts.ts';

/** Asks for the name of the new base and says what it will be. */
export function Restore({ base, snapshot, onStarted, onClose }: { base: BaseDescription; snapshot: SnapshotSummary; onStarted: (id: Id<'move'>) => void; onClose: () => void }) {
  const [name, setName] = useState(() => nameForCopy(base.name, snapshot.takenAt, base.timeZone));
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    if (!name.trim()) return;
    const move = await call('restoreSnapshot', { params: { baseId: base.id, snapshotId: snapshot.id }, body: { name: name.trim() } });
    follow(move);
    onStarted(move.id);
    onClose();
  });
  return (
    <Dialog title={t('Restore "{name}"', { name: nameOf(snapshot) })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!name.trim()}>{t('Make the new base')}</Button></>}>
      <p>{t('This makes a new base next to "{base}", which stays as it is. Automations are switched off in the new one.', { base: base.name })}</p>
      <TextField label={t('Name of the new base')} value={name} onChange={setName} required maxLength={255} autoComplete="off" onFocus={(event) => { event.target.select(); }} error={errorAt('name')} />
      <p>
        {t('Comments, the history of records, secrets of scripts, links to forms and personal views don\'t come along.')}{' '}
        {t('You own the new base if you have all rights of an owner here. Otherwise you keep the rights that you have here. Others can open it if they have a role in this workspace, and can do no more in it than here.')}
      </p>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
