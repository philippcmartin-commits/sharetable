import { t } from '@sharetable/shared';
import type { Id, SyncView } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { Button } from '../parts/Button.tsx';
import { Dialog } from '../parts/Dialog.tsx';
import { FormError } from '../parts/FormError.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { say } from '../parts/Toasts.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useSubmit } from '../parts/useSubmit.ts';
import { readOther } from './otherBase.ts';
import { tiedTo } from './tied.ts';

interface Props { baseId: Id<'base'>; sync: SyncView; all: readonly SyncView[]; copyBaseId: Id<'base'>; onDone: () => void; onClose: () => void }
/** Says before it happens which other syncs come with it, and that those that rest go on. */
export function TakeOver({ baseId, sync, all, copyBaseId, onDone, onClose }: Props) {
  const copies = useLoad(`other-${copyBaseId}`, () => readOther(copyBaseId));
  const tied = copies.data ? tiedTo(all, sync.id, copies.data) : [sync];
  const others = tied.filter(({ id }) => id !== sync.id);
  const goesBack = tied.some(({ fields, mayCreate, mayDelete }) => mayCreate || mayDelete || fields.some((field) => field.goesBack));
  const { busy, submit, error } = useSubmit(async () => {
    await call('takeOverSync', { params: { baseId, syncId: sync.id } });
    say(t('It works with your rights now.|sync'));
    onDone();
    onClose();
  });
  return (
    <Dialog title={t('Take this sync over?')} onClose={onClose} onSubmit={submit}
      actions={<><Button onClick={onClose}>{t('Cancel')}</Button><Button look="main" type="submit" busy={busy} disabled={!copies.data}>{t('Take over')}</Button></>}>
      <p>{goesBack ? t('From now on it works with your rights. What people change in the copy then reaches the source because you are allowed to change it there.')
        : t('From now on it works with your rights. What the copy shows of the source is there because you are allowed to see it.')}</p>
      {copies.state === 'loading' && <Loading what={t('Looking what belongs to it')} />}
      {copies.state === 'failed' && <Failed error={copies.error} onRetry={copies.reload} />}
      {others.length > 0 && <div><p>{t('These syncs belong to it, because links connect their tables. You take them over too:')}</p><ul>{others.map(({ id, copy }) => <li key={id}>{copy?.tableName}</li>)}</ul></div>}
      {tied.some(({ state }) => state === 'paused') && <p>{others.length > 0 ? t('Those of them that are paused go on.') : t('It is paused, and goes on with it.')}</p>}
      <FormError>{error}</FormError>
    </Dialog>
  );
}
