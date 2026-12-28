import { useEffect, useRef, useState } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { BaseDescription, Id, RunSummary } from '@sharetable/shared';
import { call } from '../../api/call.ts';
import { Button } from '../../parts/Button.tsx';
import { Failed, Loading } from '../../parts/Loading.tsx';
import { Select } from '../../parts/Select.tsx';
import { tell } from '../../parts/Toasts.tsx';
import { useMedia } from '../../parts/useMedia.ts';
import { Go } from '../../shell/Go.tsx';
import { live } from '../../state/live.ts';
import { basePlace } from '../../state/place.ts';
import type { Place } from '../../state/place.ts';
import { useStore } from '../../state/store.ts';
import { countNew } from './newest.ts';
import type { RunFilter } from './newest.ts';
import { RunHistory } from './RunHistory.ts';
import { RUN_WORDS, durationText, momentText, signsOf } from './runWords.ts';
import { Status } from './Status.tsx';
import styles from './RunList.module.css';

const FILTERS: readonly (readonly [RunFilter, string])[] = [['all', t('Any status')], ['failed', t('Failed or interrupted')], ['running', t('Waiting or running')]];
const NOTHING: Readonly<Record<RunFilter, string>> = {
  all: t('Nothing has run yet. Every run is listed here, and so are tests.'), failed: t('No run has failed or was interrupted.'), running: t('Nothing is waiting or running now.'),
};
interface Around { base: BaseDescription; automationId: Id<'automation'> | null; openRun: Id<'run'> | null; place: (run: Id<'run'>) => Place }
/** The runs, newest first. It follows by itself, but no row moves while the pointer is on the list or somebody has scrolled. */
export function RunList({ name, ...around }: Around & { name: string | undefined }) {
  const { base, automationId } = around;
  const [list] = useState(() => new RunHistory({
    list: (status, before) => call('listRuns', { params: { baseId: base.id }, query: { status, ...(automationId ? { automationId } : {}), ...(before ? { before } : {}) } }),
    read: (runId) => call('readRun', { params: { baseId: base.id, runId } }),
  }, automationId));
  const { filter, stage, shown, newest, error } = useStore(list.state);
  const [isFetching, setFetching] = useState(false);
  useEffect(() => { const leave = live.listen((news) => { list.hear(news); }); list.open(); return () => { leave(); list.close(); }; }, [list]);

  const scroller = useRef<HTMLDivElement>(null);
  const isPointed = useRef(false);
  // A finger says nothing before it touches, so on such a screen new runs always wait for the button.
  const isTouch = useMedia('(hover: none)');
  const look = (): void => { list.hold(isTouch || isPointed.current || (scroller.current?.scrollTop ?? 0) > 0 || scroller.current?.querySelector(':focus-visible') != null); };
  const latest = useRef(look);
  latest.current = look;
  useEffect(() => { latest.current(); }, [isTouch]);
  const fresh = countNew(shown, newest);
  const title = !automationId ? t('All runs') : name === null || name === undefined ? t('Runs of this automation') : t('Runs of {name}', { name });
  const more = (): void => { setFetching(true); tell(list.more().finally(() => { setFetching(false); })); };
  // The button is gone then, so the focus goes to the newest one.
  const showNew = (): void => { list.release(); scroller.current?.scrollTo({ top: 0 }); requestAnimationFrame(() => { scroller.current?.querySelector('a')?.focus(); }); };
  return (
    // With the button for the new ones, or it would be gone when the pointer comes to it.
    <section aria-label={title} className={styles['side']} onPointerEnter={() => { isPointed.current = true; look(); }} onPointerLeave={() => { isPointed.current = false; look(); }}>
      <header>
        {automationId ? <Go to={basePlace(base.id, { part: 'automations', automationId })}>{t('‹ Back to the automation')}</Go> : <Go to={basePlace(base.id, { part: 'automations' })}>{t('‹ All automations')}</Go>}
        <h1>{title}</h1>
        <div className={styles['tools']}>
          <Select<RunFilter> label={t('Which runs')} value={filter} options={FILTERS} onChange={(next) => { list.open(next); }} />
          <span role="status">{fresh > 0 && <Button look="quiet" icon="arrowUp" onClick={showNew}>{tCount(fresh, '{count} new|run', '{count} new|runs')}</Button>}</span>
        </div>
      </header>
      <div ref={scroller} className={styles['scroller']} onScroll={look} onFocus={look} onBlur={() => { requestAnimationFrame(() => { latest.current(); }); }}>
        {stage === 'loading' && <Loading what={t('Loading runs')} />}
        {stage === 'failed' && <Failed error={error} onRetry={() => { list.open(); }} />}
        {stage === 'ready' && shown.runs.length === 0 && <p className={styles['none']}>{NOTHING[filter]}</p>}
        <ul aria-label={t('Runs')}>{shown.runs.map((run) => <Row key={run.id} run={run} {...around} />)}</ul>
        {shown.next && <p className={styles['more']}><Button busy={isFetching} onClick={more}>{t('Show more')}</Button></p>}
      </div>
    </section>
  );
}
function Row({ run, automationId, openRun, place }: Around & { run: RunSummary }) {
  const { id, status, record, error, automationName } = run;
  const facts = [record && (record.name || t('Unnamed record')), durationText(run), ...signsOf(run)].filter((one) => one !== null);
  return (
    <li>
      <Go to={place(id)} className={styles['row']} current={id === openRun}>
        <span className={styles['first']}><Status words={RUN_WORDS[status]} /><time dateTime={run.startedAt ?? run.queuedAt}>{momentText(run.startedAt ?? run.queuedAt, Date.now())}</time></span>
        {automationId === null && <strong>{automationName}</strong>}
        <span className={styles['facts']}>{facts.join(' · ')}</span>
        {error && <span className={styles['error']}>{error}</span>}
      </Go>
    </li>
  );
}
