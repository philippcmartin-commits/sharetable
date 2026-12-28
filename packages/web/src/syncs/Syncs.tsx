import { t } from '@sharetable/shared';
import type { BaseDescription, SyncView } from '@sharetable/shared';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Button } from '../parts/Button.tsx';
import { askAbout } from '../shell/asked.ts';
import { Go } from '../shell/Go.tsx';
import { basePlace, usePlace } from '../state/place.ts';
import { loadBase, useBase } from '../state/places.ts';
import { may } from '../structure/rights.ts';
import { SyncCard } from './SyncCard.tsx';
import { useSyncs } from './syncList.ts';
import styles from './Syncs.module.css';

/** The syncs of the open base in both directions, or of one table: how they are, what they do, and what can be done about them. */
export default function Syncs() {
  const place = usePlace();
  const { data: base, error } = useBase();
  if (!base) return error ? <Failed error={error} onRetry={() => { void loadBase(); }} /> : <Loading />;
  const table = place.page === 'base' ? base.tables.find(({ id }) => id === place.tableId) : undefined;
  return (
    <div className={styles['page']}>
      <header className={styles['header']}><h1>{t('Syncs')}</h1><p>{table ? `${base.name} / ${table.name}` : base.name}</p></header>
      {may(base, 'access.manage') ? <List key={base.id} base={base} tableId={table?.id ?? null} /> : <p className={styles['soft']}>{t('Only people who manage access in this base can see its syncs.')}</p>}
    </div>
  );
}
function List({ base, tableId }: { base: BaseDescription; tableId: string | null }) {
  const { syncs, error, reload } = useSyncs(base.id, { isLasting: true });
  if (!syncs) return error ? <Failed error={error} onRetry={reload} /> : <Loading what={t('Loading the syncs')} />;
  const ownSide = ({ direction, source, copy }: SyncView) => (direction === 'in' ? copy : source);
  const shown = tableId ? syncs.filter((sync) => ownSide(sync)?.tableId === tableId) : syncs;
  const [into, out] = [shown.filter(({ direction }) => direction === 'in'), shown.filter(({ direction }) => direction === 'out')];
  const cards = (some: readonly SyncView[]) => some.map((sync) => <SyncCard key={sync.id} base={base} sync={sync} all={syncs} onChanged={reload} />);
  return (
    <>
      <p className={styles['soft']}>{t('A sync keeps a copy of a table in another base up to date. The table it is taken from is the source.')} <Go to={{ page: 'help', topic: 'syncs' }}>{t('How syncs work')}</Go></p>
      {tableId && <p><Go to={basePlace(base.id, { part: 'syncs' })}>{t('All syncs of this base')}</Go></p>}
      <section className={styles['side']} aria-labelledby="syncs-in">
        <h2 id="syncs-in">{t('From other bases into this one')}</h2>
        {into.length === 0 && <p className={styles['soft']}>{tableId ? t('This table isn\'t a copy.') : t('No table of this base is a copy.')}</p>}
        {cards(into)}
        {!tableId && may(base, 'schema.manage') && <div><Button icon="plus" onClick={() => { askAbout(base)({ kind: 'newSync' }); }}>{t('Sync from another base')}</Button></div>}
      </section>
      <section className={styles['side']} aria-labelledby="syncs-out">
        <h2 id="syncs-out">{t('From this base into others')}</h2>
        {out.length === 0 && <p className={styles['soft']}>{tableId ? t('No other base has a copy of this table.') : t('No other base has a copy of a table of this one.')}</p>}
        {cards(out)}
      </section>
    </>
  );
}
