import { useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@toastable/shared';
import { sayWithUndo } from '../../drafts/sayWithUndo.ts';
import { Button, IconButton } from '../../parts/Button.tsx';
import { MenuButton } from '../../parts/Menu.tsx';
import type { MenuItem } from '../../parts/Menu.tsx';
import { say } from '../../parts/Toasts.tsx';
import { useEditing } from '../editing.ts';
import { describe, publish, readAutomation, switchState } from '../list/automationActions.ts';
import { ParallelDialog } from './ParallelDialog.tsx';
import { stateWords } from './stateWords.ts';
import styles from './Head.module.css';

const SAVING = { saved: t('Saved'), waiting: t('Saving…'), saving: t('Saving…'), failed: t('Not saved') } as const;
/** Name, what runs, and everything that is about the whole automation. */
export function EditorHead({ name, menu, back, isTesting, onMissing }: { name: string; menu: readonly MenuItem[]; /** On small screens: the way to the list. */ back: ReactNode;
  isTesting: boolean; /** Something keeps it from being published. */ onMissing: () => void }) {
  const { base, open, state, ask } = useEditing();
  const { view, history, saving, conflict } = state;
  const [isAsking, setAsking] = useState(false);
  // What isn't saved yet isn't what runs either.
  const hasChanges = view.hasChanges || saving !== 'saved' || conflict !== null;
  const words = stateWords({ ...view, hasChanges });
  const isPublishable = view.liveVersion === null || hasChanges;
  const tryPublish = async (andSwitchOn: boolean): Promise<void> => {
    if (!await open.flush()) { say(t('The last changes are not saved yet, so nothing was published.'), { bad: true }); return; }
    // What was missing can have come from elsewhere since the last save, such as a mail server.
    if (open.state.get().view.problems.length > 0) open.update(await readAutomation(base.id, view.id));
    if (open.state.get().view.problems.length > 0) { onMissing(); return; }
    open.update(await publish(base.id, open.state.get().view, andSwitchOn));
  };
  const act = (work: Promise<unknown>): void => { work.catch((error: unknown) => { say(error instanceof Error ? error.message : t('Something went wrong.'), { bad: true }); }); };
  const live = view.live;
  const items: MenuItem[] = [
    { label: t('Back to the published version'), icon: 'history', why: live === null ? t('It was never published.') : hasChanges ? undefined : t('There are no changes.'), onSelect: () => {
      if (!live) return;
      open.change({ trigger: live.trigger, steps: live.steps as typeof open.draft.steps }, t('going back to the published version'));
      sayWithUndo(t('This is the published version again.'), open);
    } },
    { label: t('Runs at the same time'), icon: 'repeat', onSelect: () => { setAsking(true); } },
    ...menu,
  ];
  const [undoing, redoing] = [history.past.at(-1)?.label, history.future.at(-1)?.label];
  return (
    <header className={styles['head']}>
      <div className={styles['title']}>
        {back}<h1>{name}</h1><span className={styles['badge']} data-tone={words.tone}>{words.short}</span>
        <span role="status" className={styles['saving']} data-saving={saving}>{conflict ? SAVING.failed : SAVING[saving]}</span>
        <span className={styles['more']}><MenuButton label={t('More about this automation')} items={items} /></span>
      </div>
      <div className={styles['actions']}>
        <IconButton icon="undo" label={undoing ? t('Undo {what} (Ctrl+Z)', { what: undoing }) : t('Undo')} disabled={!undoing} onClick={() => { open.undo(); }} />
        <IconButton icon="redo" label={redoing ? t('Redo {what} (Ctrl+Shift+Z)', { what: redoing }) : t('Redo')} disabled={!redoing} onClick={() => { open.redo(); }} />
        <Button icon="play" busy={isTesting} onClick={() => { ask({ kind: 'test', stepId: null }); }}>{t('Test')}</Button>
        {view.state !== 'off' && <Button onClick={() => { act(switchState(base.id, view, false).then((next) => { open.update(next); })); }}>{t('Switch off')}</Button>}
        {view.state !== 'on' && view.liveVersion !== null && <Button
          onClick={() => { act(switchState(base.id, view, true).then((next) => { open.update(next); })); }}>{view.state === 'pausedLoop' ? t('Go on') : t('Switch on')}</Button>}
        {isPublishable && <Button look={view.state === 'off' ? 'plain' : 'main'} onClick={() => { act(tryPublish(false)); }}>{t('Publish')}</Button>}
        {isPublishable && view.state === 'off' && <Button look="main" onClick={() => { act(tryPublish(true)); }}>{t('Publish and switch on')}</Button>}
      </div>
      <p className={styles['state']}>{words.text}</p>
      {isAsking && <ParallelDialog now={view.parallelRuns} onClose={() => { setAsking(false); }}
        onSave={async (parallelRuns) => { open.update(await describe(base.id, view.id, { parallelRuns })); }} />}
    </header>
  );
}
