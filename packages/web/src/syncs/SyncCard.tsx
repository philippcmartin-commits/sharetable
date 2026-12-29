import { useState, type ReactNode } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription, SyncPlace, SyncView } from '@toastable/shared';
import { Button } from '../parts/Button.tsx';
import { Icon } from '../parts/Icon.tsx';
import { Say } from '../parts/Say.tsx';
import { When } from '../parts/When.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { call } from '../api/call.ts';
import { Go } from '../shell/Go.tsx';
import { basePlace } from '../state/place.ts';
import { loadBase } from '../state/places.ts';
import { Filling } from './Filling.tsx';
import { lastCompared } from './logTexts.ts';
import { pauseOf } from './pauses.ts';
import { SyncActions } from './SyncActions.tsx';
import { SyncContents } from './SyncContents.tsx';
import { SyncLog } from './SyncLog.tsx';
import { waysText } from './words.ts';
import { ZonesNotice } from './ZonesNotice.tsx';
import styles from './Syncs.module.css';

/** One sync, seen from the open base. `all`: those of this base, because some belong together. */
export function SyncCard({ base, sync, all, onChanged }: { base: BaseDescription; sync: SyncView; all: readonly SyncView[]; onChanged: () => void }) {
  const { id, direction, source, copy, state, progress, keeper, isMine } = sync;
  const [own, other] = direction === 'in' ? [copy, source] : [source, copy];
  const [open, setOpen] = useState<'contents' | 'log' | null>(null);
  const pause = pauseOf(sync);
  const isFilling = progress !== null;
  // Asked again when it changes how it is, because then something new is in it.
  const { data: log } = useLoad(`log-${id}-${state}-${isFilling}`, () => call('readSyncLog', { params: { baseId: base.id, syncId: id }, query: {} }));
  const compared = log ? lastCompared(log.entries) : null;
  const title = own?.tableName ?? t('A table that is in the trash, or not open to you');
  const section = (part: 'contents' | 'log', label: string) => <Button look="quiet" icon={open === part ? 'down' : 'right'} aria-expanded={open === part} onClick={() => { setOpen(open === part ? null : part); }}>{label}</Button>;
  return (
    <article className={styles['card']} aria-label={title} data-state={state}>
      <header>
        <h3>{own ? <Go to={basePlace(own.baseId, { tableId: own.tableId })}>{own.tableName}</Go> : title}</h3>
        <p className={styles['state']}><Icon name={state === 'paused' ? 'warn' : 'check'} size={14} />{state === 'paused' ? t('Paused') : isFilling ? t('On, comparing') : t('On|state')}</p>
      </header>
      <p><Other isSource={direction === 'in'} place={other} /></p>
      {pause && <div className={styles['pause']}><p><strong>{pause.why}</strong></p><p>{pause.todo}</p></div>}
      {progress && <Filling progress={progress} label={t('All records are being compared.')} />}
      <dl className={styles['facts']}>
        <dt>{t('Which way')}</dt><dd>{waysText(sync)}</dd>
        <dt>{t('Works with the rights of')}</dt><dd>{isMine ? t('You|rights') : keeper?.name ?? t('Another person|rights')}</dd>
        {compared && <><dt>{t('All records compared')}</dt><dd><When at={compared} /></dd></>}
      </dl>
      <ZonesNotice base={base} sync={sync} onChanged={() => { onChanged(); void loadBase(); }} />
      <SyncActions base={base} sync={sync} all={all} onChanged={onChanged} />
      <div className={styles['parts']}>{section('contents', t('Fields and records'))}{section('log', t('What happened'))}</div>
      {open === 'contents' && <SyncContents base={base} sync={sync} onChanged={onChanged} />}
      {open === 'log' && <SyncLog key={`${state} ${isFilling}`} baseId={base.id} syncId={id} tableId={own?.tableId ?? null} />}
    </article>
  );
}
/** null: this person can't open it, so nothing more is said about it. */
function Other({ isSource, place }: { isSource: boolean; place: SyncPlace | null }) {
  if (!place) return isSource ? t('Taken from another base that isn\'t open to you') : t('Copied to another base that isn\'t open to you');
  const link = (words: ReactNode) => <Go to={basePlace(place.baseId, { tableId: place.tableId })}>{words}</Go>;
  const { baseName: base, tableName: table } = place;
  return isSource
    ? <Say text="Taken from <link>{base} / {table}</link>" base={base} table={table} link={link} />
    : <Say text="Copied to <link>{base} / {table}</link>" base={base} table={table} link={link} />;
}
