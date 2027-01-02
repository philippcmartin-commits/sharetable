import { useId, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { t } from '@toastable/shared';
import type { SessionInfo } from '@toastable/shared';
import { call } from '../api/call.ts';
import { BaseMark } from '../looks/BaseMark.tsx';
import { Icon } from '../parts/Icon.tsx';
import { useLoad } from '../parts/useLoad.ts';
import { useModal } from '../parts/useModal.ts';
import { goTo, pathOf, usePlace } from '../state/place.ts';
import { useBase, useWorkspaces } from '../state/places.ts';
import { findGoals } from './find.ts';
import { goalsOf } from './goals.ts';
import type { Goal } from './goals.ts';
import { isJumping } from './jumping.ts';
import { openedLast } from './opened.ts';
import styles from './Jump.module.css';

const KINDS: Record<Goal['kind'], string> = { base: t('Base'), table: t('Table'), interface: t('Interface'), view: t('View'), page: t('Page') };
const close = (): void => { isJumping.set(false); };
/** The window behind Ctrl+K. Without letters it has what was opened last, and all bases. */
export function Jump({ info }: { info: SessionInfo }) {
  const id = useId();
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const place = usePlace();
  const { data: workspaces } = useWorkspaces();
  const { data: base } = useBase();
  const loaded = useLoad('destinations', () => call('listDestinations'));
  const destinations = loaded.state === 'ready' ? loaded.data : null;
  const { ref, events } = useModal(close);
  const goals = useMemo(() => goalsOf({ info, workspaces: workspaces ?? [], destinations, base }), [info, workspaces, destinations, base]);
  // While it is open, nothing else is opened.
  const last = useMemo(() => openedLast(info.user.id), [info.user.id]);
  const here = pathOf(place);
  const isSearch = text.trim() !== '';
  const recent = isSearch ? [] : last.flatMap((key) => goals.filter((goal) => goal.key === key && !here.startsWith(pathOf(goal.to)))).slice(0, 5);
  const shown = isSearch ? findGoals(goals, text, last) : [...recent, ...goals.filter(({ kind }) => kind === 'base')];
  const open = (goal: Goal | undefined, isApart: boolean): void => {
    if (!goal) return;
    if (isApart) { window.open(pathOf(goal.to), '_blank', 'noopener'); return; }
    close();
    goTo(goal.to);
  };
  const move = (event: KeyboardEvent): void => {
    const to = { ArrowDown: at + 1, ArrowUp: at - 1 }[event.key];
    if (to !== undefined) { event.preventDefault(); const next = (to + shown.length) % Math.max(1, shown.length); setAt(next); document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' }); }
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); open(shown[at], event.ctrlKey || event.metaKey); }
  };
  const heading = (index: number): string | null => (isSearch ? null : index === 0 && recent.length > 0 ? t('Opened last') : index === recent.length ? t('All bases') : null);
  return (
    <dialog ref={ref} className={styles['window']} aria-label={t('Jump to …')} {...events} onClick={(event) => { if (event.target === ref.current) close(); }}>
      <div className={styles['inside']}>
        <label className={styles['search']}><Icon name="search" />
          <input type="search" role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={shown[at] ? `${id}-${at}` : undefined} aria-label={t('Jump to …')}
            placeholder={t('Name of a base, a table, a view or an interface')} value={text} onKeyDown={move} onChange={({ target }) => { setText(target.value); setAt(0); }} /></label>
        <ul id={id} role="listbox" aria-label={t('Jump to …')} aria-busy={loaded.state === 'loading'}>
          {shown.map((goal, index) => (
            <li key={`${goal.kind} ${goal.key} ${index < recent.length}`} role="presentation">
              {heading(index) !== null && <p className={styles['heading']} aria-hidden="true">{heading(index)}</p>}
              <div id={`${id}-${index}`} role="option" aria-selected={index === at} className={styles['goal']} onPointerMove={() => { setAt(index); }}
                onClick={(event) => { open(goal, event.ctrlKey || event.metaKey); }}>
                {goal.base ? <BaseMark base={goal.base} /> : <span className={styles['icon']}><Icon name={goal.icon} /></span>}
                <b>{goal.name}</b>{goal.where && <span className={styles['where']}>{goal.where}</span>}<span className={styles['kind']}>{KINDS[goal.kind]}</span>
              </div>
            </li>
          ))}
        </ul>
        {isSearch && shown.length === 0 && <p className={styles['none']} role="status">{loaded.state === 'loading' ? t('Loading…') : t('Nothing found')}</p>}
        {loaded.state === 'failed' && <p className={styles['none']} role="status">{t('Only bases can be found now, because the server didn’t answer.')}</p>}
      </div>
    </dialog>
  );
}
