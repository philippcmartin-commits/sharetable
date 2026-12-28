import { memo, useCallback, useId, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { t, tCount } from '@sharetable/shared';
import type { SelectOption } from '@sharetable/shared';
import { HUES } from '../../look/hues.ts';
import { names } from '../../look/names.ts';
import { focusSoon } from '../../parts/focusBack.ts';
import { Button, IconButton } from '../../parts/Button.tsx';
import { ChoiceList } from '../../parts/ChoiceList.tsx';
import { Labelled } from '../../parts/TextField.tsx';
import { LONGEST_NAME, MOST_OPTIONS, movedOption, newOption, optionsFromLines } from './optionList.ts';
import styles from './OptionsEditor.module.css';

const COLOURS = HUES.map(([id, name]) => ({ id, name, hue: id }));
interface Actions {
  change: (index: number, changes: Partial<SelectOption>) => void; remove: (index: number) => void; move: (from: number, to: number) => void; addAfter: (index: number) => void;
  paste: (index: number, text: string) => void; drag: (event: PointerEvent, index: number) => void;
}
/** The options of a field: name, colour and order. `hint`: what happens to values that are there already. `many`: the text of "several at once". Whoever saves adds what is left in it. */
export function OptionsEditor({ options, hint, many, onMany, onChange }: {
  options: SelectOption[]; hint?: string | undefined; many: string | null; onMany: (many: string | null) => void; onChange: (options: SelectOption[]) => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  const [said, setSaid] = useState('');
  const [drop, setDrop] = useState<{ from: number; to: number } | null>(null);
  const dragged = useRef<typeof drop>(null);
  const latest = useRef({ options, onChange });
  latest.current = { options, onChange };
  const focusOn = (id: string | undefined): void => { focusSoon(() => { list.current?.querySelector<HTMLElement>(`[data-option="${id}"] input`)?.focus(); }); }; // no text
  // The same functions all the time, so that writing in one of a thousand lines doesn't draw the others again.
  const act = useCallback(<K extends keyof Actions>(name: K, ...args: Parameters<Actions[K]>): void => {
    const now = latest.current.options;
    const set = latest.current.onChange;
    const put = (index: number, added: SelectOption[]): void => { set(now.toSpliced(index, 0, ...added)); focusOn(added.at(-1)?.id); };
    const actions: Actions = {
      change: (index, changes) => { const old = now[index]; if (old) set(now.with(index, { ...old, ...changes })); },
      remove: (index) => { set(now.toSpliced(index, 1)); focusOn((now[index + 1] ?? now[index - 1])?.id); },
      move: (from, to) => {
        if (to < 0 || to >= now.length || from === to) return;
        set(movedOption(now, from, to));
        setSaid(t('{name}: place {place} of {count}', { name: now[from]?.name || t('Option'), place: to + 1, count: now.length }));
      },
      addAfter: (index) => { if (now.length < MOST_OPTIONS) put(index + 1, [newOption(now.length)]); },
      paste: (index, text) => {
        const isEmpty = now[index]?.name.trim() === '';
        const rest = isEmpty ? now.toSpliced(index, 1) : now;
        const added = optionsFromLines(text, rest);
        set(rest.toSpliced(isEmpty ? index : index + 1, 0, ...added));
        focusOn(added.at(-1)?.id);
      },
      drag: (event, from) => {
        const show = (next: typeof drop): void => { dragged.current = next; setDrop(next); };
        if (event.type === 'pointerdown') { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); show({ from, to: from }); return; }
        const before = dragged.current;
        if (!before) return;
        if (event.type === 'pointermove') {
          const over = document.elementsFromPoint(event.clientX, event.clientY).find((one) => one instanceof HTMLElement && one.dataset['option'] !== undefined);
          const to = over ? [...list.current?.children ?? []].indexOf(over) : -1;
          if (to >= 0 && to !== before.to) show({ ...before, to });
          return;
        }
        show(null);
        if (event.type === 'pointerup') actions.move(before.from, before.to);
      },
    };
    (actions[name] as (...given: Parameters<Actions[K]>) => void)(...args);
  }, []);
  const lines = many === null ? [] : optionsFromLines(many, options);
  return (
    <section className={styles['options']} aria-label={t('Options')}>
      <h3>{t('Options')}</h3>
      {hint && <p className={styles['hint']}>{hint}</p>}
      {options.length > 0 && (
        <ul ref={list}>
          {options.map((option, index) => (
            <OptionLine key={option.id} option={option} index={index} act={act} mark={drop && drop.to === index && drop.to !== drop.from ? (drop.to > drop.from ? 'below' : 'above') : null}
              isDragged={drop?.from === index} />
          ))}
        </ul>
      )}
      <p role="status" className="unseen">{said}</p>
      <div className={styles['adds']}>
        <Button look="quiet" icon="plus" disabled={options.length >= MOST_OPTIONS} onClick={() => { act('addAfter', options.length - 1); }}>{t('Option')}</Button>
        <Button look="quiet" icon="rows" aria-expanded={many !== null} onClick={() => { onMany(many === null ? '' : null); }}>{t('Several at once')}</Button>
      </div>
      {many !== null && (
        <div className={styles['many']}>
          <Labelled label={t('One option per line')} hint={t('Names that are there already are left out.')}>
            {(ids) => <textarea {...ids} autoFocus rows={5} value={many} onChange={({ target }) => { onMany(target.value); }} />}
          </Labelled>
          <Button disabled={lines.length === 0} onClick={() => { onChange([...options, ...lines]); onMany(null); }}>{tCount(lines.length, 'Add 1 option', 'Add {count} options')}</Button>
        </div>
      )}
    </section>
  );
}
const OptionLine = memo(function OptionLine({ option, index, act, mark, isDragged }: {
  option: SelectOption; index: number; act: <K extends keyof Actions>(name: K, ...args: Parameters<Actions[K]>) => void; mark: 'above' | 'below' | null; isDragged: boolean;
}) {
  const help = useId();
  const name = option.name || t('Option {number}', { number: index + 1 });
  const onDrag = (event: PointerEvent): void => { act('drag', event, index); };
  const onKeyDown = (event: KeyboardEvent): void => {
    const to = { ArrowUp: index - 1, ArrowDown: index + 1 }[event.key];
    if (to !== undefined) { event.preventDefault(); act('move', index, to); }
  };
  return (
    <li data-option={option.id} className={names(mark && styles[mark], isDragged && styles['dragged'])}>
      <span className={styles['handle']} onPointerDown={onDrag} onPointerMove={isDragged ? onDrag : undefined} onPointerUp={onDrag} onPointerCancel={onDrag}>
        <IconButton icon="sort" label={t('Move {name}', { name })} aria-describedby={help} onKeyDown={onKeyDown} />
        <span id={help} hidden>{t('Use the arrow keys up and down')}</span>
      </span>
      <div className={styles['colour']}>
        <ChoiceList label={t('Colour of {name}', { name })} many={false} chosen={[option.color]} choices={COLOURS} onChange={([color]) => { if (color) act('change', index, { color }); }} />
      </div>
      <input aria-label={t('Name of option {number}', { number: index + 1 })} value={option.name} maxLength={LONGEST_NAME} autoComplete="off" onChange={({ target }) => { act('change', index, { name: target.value }); }}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); act('addAfter', index); } }}
        onPaste={(event) => { const text = event.clipboardData.getData('text/plain'); if (/\n./.test(text.trim())) { event.preventDefault(); act('paste', index, text); } }} />
      <IconButton icon="cross" label={t('Remove {name}', { name })} onClick={() => { act('remove', index); }} />
    </li>
  );
});
