import { t } from '@toastable/shared';
import type { BaseDescription, TableDescription } from '@toastable/shared';
import { Icon } from '../parts/Icon.tsx';
import { Go } from '../shell/Go.tsx';
import { basePlace } from '../state/place.ts';
import { may } from '../structure/rights.ts';
import styles from '../view/Notices.module.css';
import { pauseOf } from './pauses.ts';
import { useSyncs } from './syncList.ts';
import { progressText } from './words.ts';

/** Above the views of a copy, while nothing arrives or while its records are still coming in. Nothing for an ordinary table. */
export function SyncNotice({ base, table }: { base: BaseDescription; table: TableDescription }) {
  if (!table.sync) return null;
  if (may(base, 'access.manage')) return <ForManagers base={base} table={table} syncId={table.sync.id} />;
  return table.sync.state === 'paused' ? <Line><p>{RESTS} {t('Whoever manages access to this base can see why.')}</p></Line> : null;
}
const RESTS = t('This table comes from another base, and nothing arrives from there at the moment. You see it as it was before.');
const ZONE = t('Nobody has said yet in which time zone this table shows its times. For now it is that of the other base.');
function ForManagers({ base, table, syncId }: { base: BaseDescription; table: TableDescription; syncId: string }) {
  const { syncs } = useSyncs(base.id, { isLasting: false });
  const sync = syncs?.find(({ id }) => id === syncId);
  // The description of the table can be a moment older than the list.
  const isPaused = sync ? sync.state === 'paused' : table.sync?.state === 'paused';
  const pause = sync && pauseOf(sync);
  const open = <Go to={basePlace(base.id, { part: 'syncs', tableId: table.id })}>{t('Open the sync')}</Go>;
  const asksZone = !isPaused && !sync?.progress && sync?.zones && sync.missing.length === 0;
  if (!isPaused && !sync?.progress && !asksZone) return null;
  if (asksZone) return <Line><p>{ZONE}</p>{open}</Line>;
  return (
    <Line>
      <p>{isPaused ? <>{RESTS} {pause && <>{pause.why} {pause.todo}</>}</> : sync?.progress && <>{t('Records are being compared with the other base.')} {progressText(sync.progress)}</>}</p>
      {open}
    </Line>
  );
}
const Line = ({ children }: { children: React.ReactNode }) => <div role="status" className={styles['notice']}><Icon name="fromElsewhere" />{children}</div>;
