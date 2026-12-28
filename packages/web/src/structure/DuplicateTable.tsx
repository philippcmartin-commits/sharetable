import { useEffect, useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, Id, TableDescription } from '@sharetable/shared';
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
import { loadBase } from '../state/places.ts';
import { copyName } from './freeName.ts';
import { Check } from './settings/Setting.tsx';

/** Opens the copy as soon as it is there. Whoever closes the window meanwhile is told where they are by then. */
export function DuplicateTable({ base, table, onClose }: { base: BaseDescription; table: TableDescription; onClose: () => void }) {
  const [suggested] = useState(() => copyName(table.name, base.tables.map(({ name }) => name)));
  const [name, setName] = useState(suggested);
  const [withRecords, setWithRecords] = useState(true);
  const [moveId, setMoveId] = useState<Id<'move'> | null>(null);
  const move = useMoves().find(({ id }) => id === moveId);
  const { busy, submit, error, errorAt } = useSubmit(async () => {
    // The name that nobody chose is left to the server, which also knows tables that this person can't see.
    const move = await call('duplicateTable', { params: { baseId: base.id, tableId: table.id }, body: { ...(name === suggested ? {} : { name: name.trim() }), withRecords } });
    follow(move);
    setMoveId(move.id);
  });
  const made = move?.status === 'ready' ? move.tableId : null;
  useEffect(() => {
    if (made) tell(loadBase().then(() => { goTo(basePlace(base.id, { tableId: made })); onClose(); }));
    // Only when it is there, and not again with every new function.
  }, [made]);
  if (moveId) return <Dialog title={t('Duplicate "{name}"', { name: table.name })} onClose={onClose} actions={<Button onClick={onClose}>{t('Close')}</Button>}><MoveProgress id={moveId} /></Dialog>;
  return (
    <Dialog title={t('Duplicate "{name}"', { name: table.name })} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!name.trim()}>{t('Duplicate table')}</Button></>}>
      <TextField label={t('Name')} value={name} onChange={setName} required autoFocus maxLength={255} autoComplete="off" error={errorAt('name')} onFocus={(event) => { event.target.select(); }} />
      <Check checked={withRecords} onChange={setWithRecords} hint={withRecords ? t('With their links and files.') : t('The copy has the fields and views, and no records.')}>{t('With its records')}</Check>
      <p>{t('The shared views, your own views and the rules for access come along. Automations, interfaces, links to forms, comments and the history stay with the original.')}</p>
      {table.sync && <p>{t('A sync keeps this table up to date from another base. The duplicate is an ordinary table: nothing arrives there any more, and everything in it can be changed.')}</p>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
