import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { t, tCount } from '@sharetable/shared';
import { messageOf } from '../../api/ApiError.ts';
import { useRemembered } from '../../boards/useRemembered.ts';
import { names } from '../../look/names.ts';
import { Button, IconButton } from '../../parts/Button.tsx';
import { Toasts, say, tell } from '../../parts/Toasts.tsx';
import { useMedia } from '../../parts/useMedia.ts';
import { useModal } from '../../parts/useModal.ts';
import { useStore } from '../../state/store.ts';
import { useEditing, useScope } from '../editing.ts';
import { Conflict } from '../head/Notices.tsx';
import { stepName } from '../steps/placeNames.ts';
import { CodeSession } from './CodeSession.ts';
import { Console } from './Console.tsx';
import { shownTest } from './consoleLines.ts';
import { worldOf } from './code/world.ts';
import type { ScriptStep } from '../draft/scripts.ts';
import { CodeEditor } from './editor/CodeEditor.tsx';
import type { CodePlace } from './editor/marks.ts';
import type { Counted, OpenEditor } from './editor/openEditor.ts';
import { Help } from './help/Help.tsx';
import styles from './Script.module.css';

const PARTS = [['code', t('Code')], ['console', t('Console')], ['help', t('Help')]] as const;
type Part = (typeof PARTS)[number][0];
/** "2 problems, 1 hint" */
const countText = ({ wrong, hints }: Counted): string => [wrong > 0 && tCount(wrong, '{count} problem', '{count} problems'),
  hints > 0 && tCount(hints, '{count} hint', '{count} hints')].filter(Boolean).join(', ');

/** The code of a script step over the whole screen, with its console and the help. `mayWrite`: false shows it only to read. */
export default function ScriptWindow({ step, mayWrite, onClose }: { step: ScriptStep; mayWrite: boolean; onClose: () => void }) {
  const { base, open, ask, test, state: { saving, conflict } } = useEditing();
  const { numbers } = useScope(null);
  const { stage, run, error } = useStore(test.state);
  const editor = useRef<OpenEditor | null>(null);
  const session = useRef<CodeSession | null>(null);
  const { ref, events } = useModal(onClose, () => { editor.current?.focus(); });
  const id = useId();
  const isWide = useMedia('(min-width: 900px)');
  const [part, showPart] = useState<Part>('code');
  const [help, setHelp] = useRemembered('script', 'help', ['open', 'closed']);
  const [ids, setIds] = useRemembered('script', 'names as ids', ['no', 'yes']); // no text
  const [isLarge, setLarge] = useState(false);
  const [count, setCount] = useState<Counted>({ wrong: 0, hints: 0 });
  const [isLeaving, setLeaving] = useState(false);
  const { inputs, secretNames, outputs } = step;
  // Not for each letter: the code is a part of the step too.
  const world = useMemo(() => worldOf(base, { inputs, secretNames, outputs }), [base, inputs, secretNames, outputs]);
  const code = step.code ?? '';
  const shown = shownTest({ stage, run, error: error === null ? null : messageOf(error) }, step.id, code);

  useEffect(() => {
    const now = new CodeSession(open, step.id, (other) => {
      if (other === null) return;
      editor.current?.replace(other);
      say(t('The script was changed somewhere else. This is the new one.'), { topic: 'script' });
    });
    session.current = now;
    return () => { now.close(); };
  }, [open, step.id]);
  const wrongLine = shown.stage === 'failed' && !shown.isOld ? shown.problem?.place?.line ?? null : null;
  // Only when a test ends or begins. While somebody writes, the mark takes care of itself.
  useEffect(() => { editor.current?.mark(wrongLine); }, [run?.id, stage, wrongLine]);

  const goTo = (place: CodePlace): void => { showPart('code'); requestAnimationFrame(() => { editor.current?.goTo(place); }); };
  const onTabs = (event: KeyboardEvent): void => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const next = by && PARTS[PARTS.findIndex(([one]) => one === part) + by];
    if (!next) return;
    showPart(next[0]);
    document.getElementById(`${id}-${next[0]}`)?.focus();
  };
  const isRunning = stage === 'starting' || stage === 'running';
  const isShown = (one: Part): boolean => (isWide ? one !== 'help' || help === 'open' : one === part);
  const pane = (one: Part, content: ReactNode) => (
    <section className={styles[one]} hidden={!isShown(one)} {...(isWide ? { 'aria-label': PARTS.find(([key]) => key === one)?.[1] }
      : { role: 'tabpanel', id: `${id}-${one}-panel`, 'aria-labelledby': `${id}-${one}` })}>{content}</section>
  );
  return (
    <dialog ref={ref} aria-labelledby={id} className={styles['window']} {...events}>
      <header>
        <h2 id={id} tabIndex={-1}>{stepName(step, numbers)}</h2>
        <span role="status" className={names(styles['saving'], (saving === 'failed' || conflict) && styles['bad'])}>
          {!mayWrite ? t('Only to read') : conflict || saving === 'failed' ? t('Not saved') : saving === 'saved' ? t('Saved') : t('Saving…')}</span>
        {isRunning ? <Button disabled={stage === 'starting'} onClick={() => { tell(test.stop()); }}>{t('Stop')}</Button>
          : <Button look="main" icon="play" onClick={() => { showPart('console'); ask({ kind: 'test', stepId: step.id }); }}>{t('Test this step')}</Button>}
        {isWide && <Button look="quiet" aria-pressed={help === 'open'} onClick={() => { setHelp(help === 'open' ? 'closed' : 'open'); }}>{t('Help')}</Button>}
        <IconButton icon="cross" label={t('Close')} onClick={onClose} />
      </header>
      <Conflict />
      {!isWide && (
        <div role="tablist" aria-label={t('Parts of the window')} className={styles['tabs']} onKeyDown={onTabs}>
          {PARTS.map(([one, name]) => (
            <button key={one} id={`${id}-${one}`} type="button" role="tab" aria-selected={one === part} aria-controls={`${id}-${one}-panel`} tabIndex={one === part ? 0 : -1}
              onClick={() => { showPart(one); }}>{name}</button>
          ))}
        </div>
      )}
      <div className={styles['parts']} data-help={isShown('help') || undefined} data-large={isLarge || undefined}>
        {pane('code', <>
          <CodeEditor editor={editor} first={code} world={world} withIds={ids === 'yes'} mayWrite={mayWrite} className={styles['editor']}
            onCode={(next) => { session.current?.write(next); }} onCount={setCount} onLeaving={setLeaving} />
          <footer>
            {count.wrong + count.hints > 0 ? <Button look="quiet" icon="warn" onClick={() => { editor.current?.showProblems(); }}>{countText(count)}</Button>
              : <span className={styles['note']}>{t('No problems found')}</span>}
            <span role="status" className={styles['note']}>{isLeaving ? t('Tab leaves the code now. Escape closes the window.') : t('Escape, then Tab: leave the code')}</span>
            {mayWrite && <label><input type="checkbox" checked={ids === 'yes'} onChange={({ target }) => { setIds(target.checked ? 'yes' : 'no'); }} /> {t('Write IDs instead of names')}</label>}
          </footer>
        </>)}
        {pane('console', <Console shown={shown} isLarge={isLarge} onLarge={isWide ? setLarge : null} onGoTo={goTo} />)}
        {pane('help', <Help world={world} onInsert={mayWrite ? (example) => { showPart('code'); requestAnimationFrame(() => { editor.current?.insert(example); }); } : null} />)}
      </div>
      <Toasts within={ref} />
    </dialog>
  );
}
