import { useEffect, useMemo, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { AutomationView, BaseDescription } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { tellLost } from '../drafts/lost.ts';
import type { MenuItem } from '../parts/Menu.tsx';
import { say } from '../parts/Toasts.tsx';
import { useUndoKeys } from '../drafts/useUndoKeys.ts';
import { live } from '../state/live.ts';
import { useStore } from '../state/store.ts';
import { OpenAutomation } from './draft/OpenAutomation.ts';
import { closedKinds } from './draft/closedKinds.ts';
import { LEFT_OUT } from './draft/guarded.ts';
import { findStep } from './draft/tree.ts';
import { EditingContext } from './editing.ts';
import type { Chosen, Editing, Question } from './editing.ts';
import { LoseStep } from './head/LoseStep.tsx';
import { EditorHead } from './head/EditorHead.tsx';
import { Conflict, Missing } from './head/Notices.tsx';
import { readAutomation } from './list/automationActions.ts';
import { SettingsPanel } from './settings/SettingsPanel.tsx';
import { forgetWanted, stepWanted } from './shownStep.ts';
import { Flow } from './steps/Flow.tsx';
import { MoveDialog } from './steps/MoveDialog.tsx';
import { TestBar } from './testing/TestBar.tsx';
import { TestDialog } from './testing/TestDialog.tsx';
import { TestRun } from './testing/TestRun.ts';
import { resultsOf } from './testing/results.ts';
import styles from './Automations.module.css';

const SOON_MS = 300;
/** One automation: its steps in the middle, the settings of what is chosen on the right. */
export function Editor({ base, first, name = first.name, menu, back, onChanged }: { base: BaseDescription; first: AutomationView;
  /** It can be renamed in the list while it is open. */ name?: string | undefined; menu: readonly MenuItem[]; back: ReactNode;
    /** Something that the list shows is another one now. */ onChanged: (view: AutomationView) => void }) {
  const [{ open, test }] = useState(() => {
    const at = { baseId: base.id, automationId: first.id };
    const open: OpenAutomation = new OpenAutomation(first, { read: () => readAutomation(base.id, first.id), save: (draft, ifRevision) => call('updateAutomation', { params: at, body: { draft, ifRevision } }) },
        { onLost: () => { tellLost(first.name, () => open); },
          closed: closedKinds(base), onLeftOut: (kind) => { say(LEFT_OUT[kind], { topic: 'step' }); } });
    return {
      open,
      test: new TestRun({
        start: (ask) => call('testAutomation', { params: at, body: ask }).then(({ runId }) => runId),
        read: (runId) => call('readRun', { params: { baseId: base.id, runId } }), stop: (runId) => call('stopRun', { params: { baseId: base.id, runId } }),
      }),
    };
  });
  const state = useStore(open.state);
  const { stage, run } = useStore(test.state);
  const [chosen, setChosen] = useState<Chosen>(() => stepWanted(first.id) ?? (first.trigger === null ? 'trigger' : null));
  useEffect(forgetWanted, []);
  const [question, ask] = useState<Question>(null);
  const [asked, setAsked] = useState(0);
  const { view } = state;
  useEffect(() => { onChanged(view); }, [view, onChanged]);
  // What is missing later wasn't asked for.
  useEffect(() => { if (view.problems.length === 0) setAsked(0); }, [view.problems]);
  useEffect(() => { open.open(); return () => { test.close(); void open.close(); }; }, [open, test]);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Own changes are told too, and several come shortly after each other.
    const soon = (): void => { clearTimeout(timer); timer = setTimeout(() => { readAutomation(base.id, first.id).then((next) => { open.update(next); }, () => {}); }, SOON_MS); };
    // A field that was deleted makes something missing here too.
    const stop = live.listen((news) => { if (news.type === 'again' || news.type === 'structure' || news.type === 'automationsChanged') soon(); });
    return () => { clearTimeout(timer); stop(); };
  }, [base.id, first.id, open]);
  const draft = state.history.now;
  const isThere = chosen === null || chosen === 'trigger' || findStep(draft, chosen) !== null;
  const editing = useMemo((): Editing => ({ base, open, state, draft, chosen: isThere ? chosen : null, choose: setChosen, ask, test, results: run ? resultsOf(run) :
    new Map() }), [base, open, state, draft, chosen, isThere, run, test]);
  /** The focus goes back to the card whose settings these were. */
  const close = (): void => { const id = editing.chosen; setChosen(null); requestAnimationFrame(() => { document.querySelector<HTMLElement>(`[data-card="${id}"]`)?.focus(); }); };
  const onKeyDown = (event: ReactKeyboardEvent): void => { if (event.key === 'Escape' && editing.chosen !== null && !event.defaultPrevented) close(); };
  useUndoKeys(open);
  return (
    <EditingContext value={editing}>
      <div className={styles['editor']} data-settings={editing.chosen === null ? undefined : ''} onKeyDown={onKeyDown}>
        <div className={styles['middle']}>
          <EditorHead name={name} menu={menu} back={back} isTesting={stage === 'starting' || stage === 'running'} onMissing={() => { setAsked((now) => now + 1); }} />
          <Conflict />
          <Missing asked={asked} />
          <TestBar test={test} />
          <Flow />
        </div>
        {editing.chosen !== null && <aside aria-label={t('Settings')} className={styles['settings']}><SettingsPanel onClose={close} /></aside>}
      </div>
      {question?.kind === 'move' && <MoveDialog stepId={question.stepId} onClose={() => { ask(null); }} />}
      {question?.kind === 'loseStep' && <LoseStep name={question.name} isEmail={question.isEmail} why={question.why} onYes={question.run} onClose={() => { ask(null); }} />}
      {question?.kind === 'test' && <TestDialog stepId={question.stepId} test={test} onClose={() => { ask(null); }} />}
    </EditingContext>
  );
}
