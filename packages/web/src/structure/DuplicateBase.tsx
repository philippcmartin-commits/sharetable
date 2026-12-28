import { useEffect, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Id } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { MoveProgress } from '../moving/MoveProgress.tsx';
import { follow, useMoves } from '../moving/moves.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { FormError } from '../parts/FormError.tsx';
import { TextField } from '../parts/TextField.tsx';
import { tell } from '../parts/Toasts.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { basePlace, goTo } from '../state/place.ts';
import { loadWorkspaces, useWorkspaces } from '../state/places.ts';
import { copyName } from './freeName.ts';
import { Check } from './settings/Setting.tsx';

/** Opens the copy as soon as it is there. Whoever closes the window meanwhile is told where they are by then. */
export default function DuplicateBase({ base, onClose }: { base: Pick<BaseDescription, 'id' | 'name'>; onClose: () => void }) {
  const beside = useWorkspaces().data?.find(({ bases }) => bases.some(({ id }) => id === base.id))?.bases ?? [];
  const [name, setName] = useState(() => copyName(base.name, beside.map((one) => one.name)));
  const [withRecords, setWithRecords] = useState(true);
  const [moveId, setMoveId] = useState<Id<'move'> | null>(null);
  const move = useMoves().find(({ id }) => id === moveId);
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    if (!name.trim()) return;
    const started = await call('duplicateBase', { params: { baseId: base.id }, body: { name: name.trim(), withRecords } });
    follow(started);
    setMoveId(started.id);
  });
  const made = move?.status === 'ready' ? move.baseId : null;
  useEffect(() => {
    if (made) tell(loadWorkspaces().then(() => { goTo(basePlace(made)); onClose(); }));
    // Only when it is there, and not again with every new function.
  }, [made]);
  const title = t('Duplicate "{name}"', { name: base.name });
  if (moveId) return <Dialog title={title} onClose={onClose} actions={<Button onClick={onClose}>{t('Close')}</Button>}><MoveProgress id={moveId} /></Dialog>;
  return (
    <Dialog title={title} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!name.trim()}>{t('Duplicate base')}</Button></>}>
      <TextField label={t('Name of the new base')} value={name} onChange={setName} required autoFocus maxLength={255} autoComplete="off" error={errorAt('name')} onFocus={(event) => { event.target.select(); }} />
      <Check checked={withRecords} onChange={setWithRecords} hint={withRecords ? t('With their links and files.') : t('The new base has the same tables, fields and views, and no records.')}>{t('With its records')}</Check>
      <p>{t('Tables, shared views, automations, scripts, extensions and interfaces come along. Automations are switched off in the new base until somebody has looked at them.')}</p>
      <p>
        {t('These don’t come along: secrets of scripts and the addresses that they may call, API tokens, syncs, links to forms, personal views, comments, the history of records and snapshots.')}{' '}
        {t('A table that a sync keeps up to date becomes an ordinary table.')}
      </p>
      <p>{t('You own the new base if you have all rights of an owner in this one. Otherwise you keep the rights that you have here. Others can open it if they have a role in this workspace, and can do no more in it than in this one.')}</p>
      <FormError>{error}</FormError>
    </Dialog>
  );
}
