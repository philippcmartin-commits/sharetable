import type { KeyboardEvent, ReactNode } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { DraftStep } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { Icon } from '../../parts/Icon.tsx';
import type { IconName } from '../../parts/Icon.tsx';
import { MenuButton } from '../../parts/Menu.tsx';
import { problemsAt, useEditing, useScope } from '../editing.ts';
import type { Chosen } from '../editing.ts';
import { resultText } from '../testing/results.ts';
import { TRIGGER_WORDS, STEP_WORDS } from './stepWords.ts';
import { stepSummary, triggerSummary } from './stepSummary.ts';
import { dragging } from './dragging.ts';
import { useStepMenu } from './useStepMenu.ts';
import styles from './Flow.module.css';

/** Up and down go from card to card, as they stand on the screen. */
function goBeside(event: KeyboardEvent<HTMLElement>): void {
  const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (by === undefined || event.altKey) return;
  const all = [...event.currentTarget.closest('[data-flow]')?.querySelectorAll<HTMLElement>('[data-card]') ?? []];
  const next = all[all.indexOf(event.currentTarget) + by];
  if (next) { event.preventDefault(); next.focus(); }
}
function Card({ id, icon, number, name, summary, missing, children, onKeyDown, keys }: {
  id: Exclude<Chosen, null>; icon: IconName; number: string | null; name: string; summary: string; missing: number; children?: ReactNode; onKeyDown?: (event: KeyboardEvent) => void; keys?: string;
}) {
  const { chosen, choose } = useEditing();
  return (
    <button type="button" data-card={id} aria-pressed={chosen === id} aria-keyshortcuts={keys} className={styles['card']} onClick={() => { choose(id); }}
      onKeyDown={(event) => { onKeyDown?.(event); if (!event.defaultPrevented) goBeside(event); }}>
      <span className={styles['picture']}><Icon name={icon} /></span>
      <span className={styles['words']}>
        <strong>{number && <b>{number}</b>} {name}</strong>{summary && <span>{summary}</span>}
        {missing > 0 && <span className={styles['missing']}><Icon name="warn" size={12} />{tCount(missing, 'Something is missing', '{count} things are missing')}</span>}
        {children}
      </span>
    </button>
  );
}
export function TriggerCard() {
  const { draft: { trigger }, base, state } = useEditing();
  const words = trigger.type ? TRIGGER_WORDS[trigger.type] : null;
  return <div className={styles['holder']}><Card
    id="trigger" icon={words?.icon ?? 'bolt'} number={null} name={words?.name ?? t('Choose what starts it')} summary={triggerSummary(trigger, base)} missing={problemsAt(state, null).length} /></div>;
}
export function StepCard({ step }: { step: DraftStep }) {
  const { base, state, results } = useEditing();
  const scope = useScope(step.id);
  const menu = useStepMenu();
  const { name, icon } = STEP_WORDS[step.type];
  const title = step.description || name;
  const result = results.get(step.id);
  const failure = result?.runs.find(({ error }) => error !== null)?.error;
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.altKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      menu.move(step, event.key === 'ArrowDown' ? 1 : -1);
      // In another list it is another element on the screen, and the focus goes with it.
      requestAnimationFrame(() => { document.querySelector<HTMLElement>(`[data-card="${step.id}"]`)?.focus(); });
    }
    if (event.key === 'Delete') { event.preventDefault(); menu.remove(step); }
  };
  return (
    <div className={names(styles['holder'], styles['movable'])} draggable onDragStart={(event) => { event.stopPropagation(); event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', title); dragging.set(step.id); }}
      onDragEnd={() => { dragging.set(null); }}>
      <span className={styles['grip']} aria-hidden="true"><Icon name="drag" size={14} /></span>
      <Card id={step.id} icon={icon} number={scope.numbers.get(step.id) ?? ''} name={title}
        summary={[step.description ? name : null, stepSummary(step, base, scope)].filter(Boolean).join(' ')} missing={problemsAt(state, step.id).length} onKeyDown={onKeyDown}
        keys="Alt+ArrowUp Alt+ArrowDown Delete">
        {result && <span className={styles['result']} data-status={result.status}><Icon name={result.status === 'succeeded' ? 'check' : result.status === 'failed'
          || result.status === 'interrupted' ? 'cross' : 'clock'} size={12} />{failure ? t('{name}: {text}', { name: resultText(result), text: failure }) : resultText(result)}</span>}
      </Card>
      <MenuButton label={t('More about step {number}', { number: scope.numbers.get(step.id) ?? '' })} items={menu.itemsFor(step)} />
    </div>
  );
}
