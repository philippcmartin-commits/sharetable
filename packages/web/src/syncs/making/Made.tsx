import { useState } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription, CreatedSync, Id, SyncView } from '@sharetable/shared';
import { Button } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { basePlace, goTo } from '../../state/place.ts';
import { Notices } from '../../structure/field/LossReview.tsx';
import { Filling } from '../Filling.tsx';
import { whyNotReal } from '../linking/items.ts';
import { MakeLink } from '../linking/MakeLink.tsx';
import { pauseOf } from '../pauses.ts';
import { useSyncs } from '../syncList.ts';
import styles from './Making.module.css';

/** The table is there already, and its records are still coming in. Closing the window doesn't stop that. */
export function Made({ base, made, onClose }: { base: BaseDescription; made: CreatedSync; onClose: () => void }) {
  const { syncs } = useSyncs(base.id, { isLasting: true });
  const all = [made, ...made.along].map(({ id, tableId }) => ({ tableId, sync: syncs?.find((one) => one.id === id), name: base.tables.find((table) => table.id === tableId)?.name ?? '' }));
  // One level comes along at once. What the tables of that level link to is offered here, so that nobody gets a whole base by surprise.
  const further = made.along.flatMap(({ tableId }) => {
    const table = base.tables.find(({ id }) => id === tableId);
    const isNames = (id: Id<'field'>): boolean => table?.sync?.fields.some((one) => one.fieldId === id && one.isNames) === true && whyNotReal(table, id) === undefined;
    return table ? table.fields.filter(({ id }) => isNames(id)).map((field) => ({ table, field })) : [];
  });
  const [next, setNext] = useState<(typeof further)[number] | null>(null);
  if (next) return <MakeLink base={base} table={next.table} field={next.field} onClose={() => { setNext(null); }} />;
  const open = (): void => { goTo(basePlace(base.id, { tableId: made.tableId })); onClose(); };
  return (
    <Dialog title={t('The sync is made')} size="l" onClose={onClose} onSubmit={open} actions={<><Button onClick={onClose}>{t('Close')}</Button><Button look="main" type="submit" autoFocus>{t('Open the table')}</Button></>}>
      <div className={styles['part']} role="status">
        {all.map(({ tableId, sync, name }) => sync && <State key={tableId} sync={sync} table={all.length > 1 ? name : null} />)}
        {all.some(({ sync }) => !sync || sync.progress) && <p>{t('You can close this window. The table is there already, and the rest arrives by itself.')}</p>}
      </div>
      {further.length > 0 && <section className={styles['part']} aria-label={t('Only names so far')}>
        <h3>{t('Only names so far')}</h3>
        {further.map((one) => <p key={one.field.id}>
          {t('"{field}" in "{table}" has only the names of the linked records.', { field: one.field.name, table: one.table.name })}{' '}
          <Button onClick={() => { setNext(one); }}>{t('Make it a real link')}</Button>
        </p>)}
      </section>}
      {made.warnings.length > 0 && <section className={styles['part']} aria-label={t('Worth knowing')}><h3>{t('Worth knowing')}</h3><Notices warnings={made.warnings} /></section>}
    </Dialog>
  );
}
/** `table`: its name, if there are several. */
function State({ sync, table }: { sync: SyncView; table: string | null }) {
  const pause = pauseOf(sync);
  if (sync.progress) return <Filling progress={sync.progress} label={table === null ? t('The records are coming in.') : t('The records of "{table}" are coming in.', { table })} />;
  if (!pause) return <p>{table === null ? t('All records are here.') : t('All records of "{table}" are here.', { table })}</p>;
  return <div>{table !== null && <strong>{table}</strong>}<p>{pause.why} {pause.todo}</p></div>;
}
