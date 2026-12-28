import { useId, useMemo, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { t } from '@sharetable/shared';
import type { Expression } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { IconButton } from '../../parts/Button.tsx';
import { Icon } from '../../parts/Icon.tsx';
import { Popover } from '../../parts/Popover.tsx';
import { choicesFor, leadsToFit, searchChoices } from './choices.ts';
import type { Choice, FoundChoice } from './choices.ts';
import type { Target } from './fitting.ts';
import type { Scope } from './scope.ts';
import styles from './Values.module.css';

/** Everything a setting can use, down to the single field. What fits stands on top. */
export function ValuePicker({ anchor, scope, target, onPick, onClose }: { anchor: Element; scope: Scope; target: Target; onPick: (value: Expression) => void; onClose: () => void }) {
  const id = useId();
  const [text, setText] = useState('');
  const [path, setPath] = useState<readonly Choice[]>([]);
  const [at, setAt] = useState(0);
  const top = useMemo(() => choicesFor(scope, target), [scope, target]);
  const isSearch = text.trim() !== '';
  const { good, rest } = useMemo(() => {
    if (isSearch) { const found = searchChoices(top, text); return { good: found.filter(({ fits }) => fits), rest: found.filter(({ fits }) => !fits) }; }
    const level: FoundChoice[] = (path.at(-1)?.inside?.() ?? top).map((one) => ({ ...one, above: '' }));
    const good = level.filter((one) => leadsToFit(one));
    return { good, rest: level.filter((one) => !good.includes(one)) };
  }, [top, path, text, isSearch]);
  const all = [...good, ...rest];
  const enter = (choice: Choice): void => { setPath([...path, choice]); setAt(0); setText(''); };
  const back = (): void => { setPath(path.slice(0, -1)); setAt(0); };
  const take = (choice: Choice | undefined): void => { if (choice?.value) onPick(choice.value); else if (choice?.inside) enter(choice); };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const to = { ArrowDown: at + 1, ArrowUp: at - 1 }[event.key];
    const now = all[at];
    if (to !== undefined && all.length > 0) { event.preventDefault(); const next = (to + all.length) % all.length; setAt(next);
      document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' }); }
    if (event.key === 'Enter' && !(event.target instanceof HTMLButtonElement)) { event.preventDefault(); take(now); }
    if (isSearch) return;
    if (event.key === 'ArrowRight' && now?.inside) { event.preventDefault(); enter(now); }
    if ((event.key === 'ArrowLeft' || event.key === 'Backspace') && path.length > 0) { event.preventDefault(); back(); }
  };
  const line = (choice: FoundChoice, index: number) => (
    <li key={choice.id} id={`${id}-${index}`} role="option" aria-selected={index === at}
      aria-label={[choice.above, choice.name, choice.hint, choice.inside && t('has more in it')].filter(Boolean).join(', ')} className={names(styles['choice'], index === at && styles['at'])}
      onPointerDown={(event) => { event.preventDefault(); }} onPointerMove={() => { setAt(index); }} onClick={() => { take(choice); }}>
      <Icon name={choice.icon} size={14} /><span>{choice.above && <small>{choice.above}</small>}{choice.name}{choice.hint && <small>{choice.hint}</small>}</span>
      {choice.inside && <button type="button" tabIndex={-1} aria-hidden="true" title={t('More in {name}', { name: choice.name })}
        onClick={(event) => { event.stopPropagation(); enter(choice); }}><Icon name="right" size={14} /></button>}
    </li>
  );
  return (
    <Popover anchor={anchor} label={t('Value from the automation')} onClose={onClose} onKeyDown={onKeyDown}>
      <div className={styles['picker']}>
        <input role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={all[at] ? `${id}-${at}` : undefined} aria-label={t('Search for a value')} placeholder={t('Search')}
          value={text} autoComplete="off"
          onChange={({ target: input }) => { setText(input.value); setAt(0); }} />
        {!isSearch && path.length > 0 && <div className={styles['above']}><IconButton icon="left" label={t('Back')} onClick={back} /><strong>{path.map(({ name }) => name).join(' › ')}</strong></div>}
        <ul id={id} role="listbox" aria-label={t('Values')}>
          {good.map(line)}
          {rest.length > 0 && <li role="presentation" className={styles['rest']}>{good.length > 0 ? t('Everything else') : t('Nothing here fits as it is')}</li>}
          {rest.map((one, index) => line(one, good.length + index))}
        </ul>
        {all.length === 0 && <p className={styles['nothing']}>{isSearch ? t('Nothing found. Try the name of a field.') : t('Nothing here yet.')}</p>}
      </div>
    </Popover>
  );
}
