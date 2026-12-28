import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { AutomationSummary, AutomationView, BaseDescription, Id } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { isPassing } from '../api/patiently.ts';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { Say } from '../parts/Say.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { Go } from '../shell/Go.tsx';
import { live } from '../state/live.ts';
import { basePlace, goTo, usePlace } from '../state/place.ts';
import { loadBase, useBase } from '../state/places.ts';
import { may, mayOpenScriptsMenu } from '../structure/rights.ts';
import { closedKinds } from './draft/closedKinds.ts';
import { Editor } from './Editor.tsx';
import { History } from './history/History.tsx';
import { AutomationList } from './list/AutomationList.tsx';
import { readAutomation } from './list/automationActions.ts';
import { useAutomationMenu } from './list/useAutomationMenu.tsx';
import { ScriptsMenu } from './secrets/ScriptsMenu.tsx';
import styles from './Automations.module.css';

/** The automations of the open base. */
export default function Automations() {
  const place = usePlace();
  const { data: base, error } = useBase();
  if (!base) return error ? <Failed error={error} onRetry={() => { void loadBase(); }} /> : <Loading />;
  if (!may(base, 'automation.edit')) return <Empty title={t('Automations')}><p>{t('You don\'t have the right to build automations in this base. Whoever manages its access can give it to you.')}</p>
    {mayOpenScriptsMenu(base) && <p><Say text="What its scripts share is open to you: {menu}" menu={<ScriptsMenu base={base} />} /></p>}</Empty>;
  return <Page base={base} openId={place.page === 'base' ? place.automationId : null} runs={place.page === 'base' ? place.runs : null} />;
}
const SOON_MS = 500;
function Page({ base, openId, runs }: { base: BaseDescription; openId: Id<'automation'> | null; runs: Id<'run'> | 'all' | null }) {
  const loaded = useLoad(`automations-${base.id}`, () => call('listAutomations', { params: { baseId: base.id } }).then(({ automations }) => automations));
  const { reload } = loaded;
  // What was there stays while the server is away.
  const last = useRef<readonly AutomationSummary[] | null>(null);
  if (loaded.data) last.current = loaded.data;
  // Runs can begin and end many times in a second, so it is fetched after a moment.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = live.listen((news) => {
      if (news.type === 'again' || news.type === 'structure' || news.type === 'automationsChanged' || news.type === 'runChanged') timer ??= setTimeout(() => { timer = undefined; reload(); }, SOON_MS);
    });
    return () => { clearTimeout(timer); stop(); };
  }, [reload]);
  const open = useCallback((id: Id<'automation'> | null): void => { goTo(basePlace(base.id, { part: 'automations', automationId: id })); }, [base.id]);
  /** What the editor knows is newer than the list. */
  const [newest, setNewest] = useState<AutomationView | null>(null);
  const all = (last.current ?? []).map((one) => (one.id === newest?.id ? { ...one,
    state: newest.state, hasChanges: newest.hasChanges, liveVersion: newest.liveVersion, liveProblems: newest.liveProblems, trigger: newest.trigger } : one));
  const { itemsFor, dialog } = useAutomationMenu({ baseId: base.id, closed: closedKinds(base), all, onChanged: reload, onOpen: (id) => { if (id !== null || openId !== null) open(id); } });
  const now = all.find(({ id }) => id === openId);
  if (loaded.state === 'failed' && !(last.current && isPassing(loaded.error))) return <Failed error={loaded.error} onRetry={reload} />;
  if (!last.current) return <Loading what={t('Loading automations')} />;
  if (runs) return <History key={openId} base={base} automationId={openId} name={now?.name} openRun={runs === 'all' ? null : runs} />;
  return (
    <div className={styles['page']} data-open={openId ? '' : undefined}>
      <div className={styles['list']}><AutomationList base={base} all={all} openId={openId} itemsFor={itemsFor} onChanged={reload} onOpen={open} /></div>
      {openId ? <OpenOne key={openId} base={base} id={openId} name={now?.name} menu={now ? itemsFor(now) : []} onChanged={setNewest} /> : (
        <div className={styles['nothing']}>
          {all.length === 0 ? <Empty title={t('No automations yet')}><p>{t('An automation does something by itself: when a record matches conditions, when a form is sent, or every morning at nine. Begin with "New".')}</p></Empty>
            : <Empty title={t('Choose an automation')}><p>{t('Or begin a new one.')}</p></Empty>}
        </div>
      )}
      {dialog}
    </div>
  );
}
function OpenOne({ base, id, name, menu, onChanged }: { base: BaseDescription; id: Id<'automation'>; name: string | undefined; menu: Parameters<typeof Editor>[0]['menu'];
  onChanged: (view: AutomationView) => void }) {
  const loaded = useLoad(id, () => readAutomation(base.id, id));
  const first = useRef<AutomationView | null>(null);
  first.current ??= loaded.data;
  const back = <span className={styles['back']}><Go to={basePlace(base.id, { part: 'automations' })} label={t('All automations')}>{t('‹ All')}</Go></span>;
  if (first.current) return <Editor base={base} first={first.current} name={name} menu={menu} back={back} onChanged={onChanged} />;
  return loaded.state === 'failed' ? <div className={styles['nothing']}>{back}<Failed error={loaded.error} onRetry={loaded.reload} /></div> : <Loading what={t('Loading the automation')} />;
}
