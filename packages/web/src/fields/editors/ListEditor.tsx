import { useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { t } from '@toastable/shared';
import { names } from '../../look/names.ts';
import type { Choice } from '../../parts/ChoiceList.tsx';
import { Icon } from '../../parts/Icon.tsx';
import { Popover } from '../../parts/Popover.tsx';
import { Say } from '../../parts/Say.tsx';
import { holdPage } from '../../state/leaving.ts';
import { idOfNew, nameOfNew } from '../newItems.ts';
import type { After, CellEditorProps } from '../types.ts';
import { useLeave } from './useLeave.ts';
import styles from './ListEditor.module.css';

/** Choosing one or several from a list with a search: options, people and records. One saves at once, several when it is closed. */
export function ListEditor({ field, start, place, onSave, onClose, many, chosen: old, choices, isLoading = false, note, nothing = t('Nothing found'), onSearch, asObjects = false, onNew }: CellEditorProps & {
  many: boolean; chosen: readonly string[]; choices: readonly Choice[]; isLoading?: boolean;
  /** Below the list, for example that there is more to find. */ note?: string | undefined; /** Said when nothing fits what was typed. */ nothing?: string; /** The list comes from the server. */ onSearch?: (text: string) => void;
  /** Saves `{ id, name }`, so that the names are shown before the server has answered. */ asObjects?: boolean;
  /** What isn't in the list can be made. Gives its look as the first, the second … new one. It is saved as `{ name }`. */ onNew?: ((count: number) => { hue?: string }) | undefined;
}) {
  const id = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [isOpen, setOpen] = useState(place === 'cell');
  const [text, setText] = useState(start ?? '');
  const [draft, setDraft] = useState<readonly string[] | null>(null);
  const [at, setAt] = useState(0);
  const isOver = useRef(false);
  const chosen = draft ?? old;
  const known = useRef(new Map<string, Choice>());
  for (const one of choices) known.current.set(one.id, one);
  for (const one of chosen) { const name = nameOfNew(one); if (name !== null && !known.current.has(one)) known.current.set(one, { id: one, name, ...onNew?.(0) }); }
  const wanted = text.trim().toLowerCase();
  const found = onSearch ? choices : choices.filter(({ name }) => name.toLowerCase().includes(wanted));
  const isThere = [...found, ...chosen.flatMap((one) => known.current.get(one) ?? [])].some(({ name }) => name.trim().toLowerCase() === wanted);
  const added: Choice | null = onNew && wanted !== '' && !isLoading && !isThere
    ? { id: idOfNew(text.trim()), name: text.trim(), ...onNew(chosen.filter((one) => nameOfNew(one) !== null).length) } : null;
  const shown = added ? [...found, added] : found;
  const valueOf = (ids: readonly string[]): unknown => {
    const all = ids.map((one) => { const name = nameOfNew(one); return name !== null ? { name } : asObjects ? { id: one, name: known.current.get(one)?.name ?? '', ...besideOf(known.current.get(one)) } : one; });
    return many ? (all.length > 0 ? all : null) : all[0] ?? null;
  };
  const finish = (ids: readonly string[], after: After): void => {
    if (isOver.current) return;
    isOver.current = place === 'cell';
    setOpen(false); setText(''); setDraft(null); setAt(0);
    if (ids.join() === old.join()) onClose(after); else onSave(valueOf(ids), after);
  };
  const isChanged = draft !== null;
  useEffect(() => (isChanged ? holdPage() : undefined), [isChanged]);
  useLeave(() => { if (isChanged) finish(chosen, 'gone'); });
  const pick = (one: Choice | undefined, after: After): void => {
    if (!one) return;
    known.current.set(one.id, one);
    if (!many) { finish(chosen.includes(one.id) ? [] : [one.id], after); return; }
    setDraft(chosen.includes(one.id) ? chosen.filter((other) => other !== one.id) : [...chosen, one.id]);
    if (text) { setText(''); onSearch?.(''); setAt(0); }
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    const inCell = place === 'cell';
    if (move) { event.preventDefault(); const next = (at + move + shown.length) % Math.max(1, shown.length); setAt(next); document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' }); }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey || (shown.length === 0 && !isLoading)) finish(chosen, inCell ? 'down' : 'stay');
      // Until the answer is there, the list belongs to an earlier text.
      else if (!isLoading) pick(shown[at], inCell ? 'down' : 'stay');
    }
    if (event.key === 'Tab') { event.preventDefault(); finish(chosen, inCell ? (event.shiftKey ? 'left' : 'right') : 'stay'); }
    if (event.key === 'Backspace' && text === '' && chosen.length > 0) setDraft(chosen.slice(0, -1));
    if (event.key === 'Escape') { event.preventDefault(); finish(old, 'stay'); }
    event.stopPropagation();
  };
  const tags = chosen.map((one) => <span key={one} className={styles['tag']} data-hue={known.current.get(one)?.hue ?? ''}>{known.current.get(one)?.name ?? '…'}<Beside one={known.current.get(one)} /></span>);
  return (
    <>
      {place === 'cell' ? <div ref={setAnchor} className={styles['cell']}>{tags}</div>
        : <button type="button" ref={setAnchor} className={styles['record']} aria-haspopup="listbox" aria-expanded={isOpen} aria-label={t('{field}, change', { field: field.name })} onClick={() => {
          isOver.current = false; setOpen(true); onSearch?.(''); }}>{tags.length > 0 ? tags : <span className={styles['none']}>{t('Choose')}</span>}</button>}
      {isOpen && anchor && (
        <Popover anchor={anchor} label={field.name} onClose={() => { finish(chosen, 'stay'); }}>
          <div className={styles['panel']} onKeyDown={onKeyDown}>
            <input autoFocus role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={shown[at] ? `${id}-${at}` : undefined} aria-label={t('Search in {name}', { name: field.name })}
              placeholder={t('Search')} value={text} onChange={({ target }) => { setText(target.value); setAt(0); onSearch?.(target.value); }} />
            <ul id={id} role="listbox" aria-label={field.name} aria-multiselectable={many}>
              {shown.map((one, index) => (
                <li key={one.id} id={`${id}-${index}`} role="option" aria-selected={chosen.includes(one.id)} className={names(index === at && styles['at'])}
                  onPointerDown={(event) => { event.preventDefault(); }} onPointerMove={() => { setAt(index); }} onClick={() => { pick(one, 'stay'); }}>
                  <span className={styles['check']}>{one === added ? <Icon name="plus" size={14} /> : chosen.includes(one.id) && <Icon name="check" size={14} />}</span>
                  {one === added ? <span className={styles['new']}><Say text="Create <b>{name}</b>" name={one.name} b={(words) => <span className={styles['tag']} data-hue={one.hue ?? ''}>{words}</span>} /></span>
                    : <span className={styles['tag']} data-hue={one.hue ?? ''}>{one.name}</span>}
                  {one.beside && <small>{one.beside}</small>}
                </li>
              ))}
            </ul>
            {(found.length === 0 || note) && !added && <p>{isLoading ? t('Loading…') : note ?? (wanted === '' ? t('Nothing found') : nothing)}</p>}
          </div>
        </Popover>
      )}
    </>
  );
}
const besideOf = (one: Choice | undefined): { beside?: string } => (one?.beside ? { beside: one.beside } : {});
const Beside = ({ one }: { one: Choice | undefined }) => (one?.beside ? <small> · {one.beside}</small> : null);
