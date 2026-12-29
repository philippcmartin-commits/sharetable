import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { t } from '@toastable/shared';
import type { FieldDescription } from '@toastable/shared';
import { names } from '../../look/names.ts';
import { Icon } from '../../parts/Icon.tsx';
import { Say } from '../../parts/Say.tsx';
import { Labelled } from '../../parts/TextField.tsx';
import { inserted, insertables, searchInsertables, wordEnd } from './insertable.ts';
import type { Insertable } from './insertable.ts';
import styles from './FormulaEditor.module.css';

/** What the server says about a formula. `at`: its first wrong character, counted from 0; null if it says none. */
export interface WrongFormula { message: string; at: number | null }

interface Props {
  formula: string; fields: readonly FieldDescription[] | null; /** Shown while nothing is written. */ example?: string; wrong: WrongFormula | null;
  /** false: it is checked while somebody writes, so a mistake must not move the cursor. */ takesFocus?: boolean; onChange: (formula: string) => void;
}
/** A formula, with a list of what can be put into it. `fields` null: a rollup, which knows the word "values" instead of fields. */
export function FormulaEditor({ formula, fields, example, wrong, takesFocus = true, onChange }: Props) {
  const id = useId();
  const text = useRef<HTMLTextAreaElement>(null);
  const cursor = useRef<number | null>(null);
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState(0);
  const all = useMemo(() => insertables(fields), [fields]);
  const shown = useMemo(() => searchInsertables(all, search), [all, search]);
  const isSearch = search.trim() !== '';
  const at = wrong?.at ?? null;
  // The wrong part is selected, so that it is seen, read out, and replaced by typing.
  useEffect(() => {
    const element = text.current;
    if (!wrong || !element || !takesFocus) return;
    element.focus();
    if (at !== null) element.setSelectionRange(at, wordEnd(element.value, at));
  }, [wrong?.message, at]);
  useEffect(() => { if (cursor.current === null) return; text.current?.focus(); text.current?.setSelectionRange(cursor.current, cursor.current); cursor.current = null; }, [formula]);
  const put = (one: Insertable | undefined): void => {
    const element = text.current;
    if (!one || !element) return;
    const next = inserted(formula, element.selectionStart, element.selectionEnd, one);
    cursor.current = next.cursor;
    onChange(next.formula);
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    const to = { ArrowDown: chosen + 1, ArrowUp: chosen - 1 }[event.key];
    if (to !== undefined) { event.preventDefault(); const next = (to + shown.length) % Math.max(1, shown.length); setChosen(next);
      document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' }); }
    if (event.key === 'Enter') { event.preventDefault(); put(shown[chosen]); }
  };
  const now = shown[chosen];
  return (
    <div className={styles['editor']}>
      <Labelled label={t('Formula')} error={wrong && (at === null ? wrong.message : at >= formula.length ? t('{problem} (at the end)', { problem: wrong.message })
        : t('{problem} (character {number})', { problem: wrong.message, number: at + 1 }))}>
        {(ids) => <textarea {...ids} ref={text} className={styles['text']} rows={4} spellCheck={false} autoCapitalize="off" autoComplete="off" value={formula}
          placeholder={example ?? (fields ? '{Price} * 1.19' : 'SUM(values)') /* A formula, no text. */} onChange={({ target }) => { onChange(target.value); }} />}
      </Labelled>
      <div className={styles['parts']}>
        <label className={styles['search']}><Icon name="search" /><span className="unseen">{fields ? t('Find a field or a function to put in') : t('Find a function to put in')}</span>
          <input role="combobox" aria-expanded="true" aria-controls={id} aria-activedescendant={now ? `${id}-${chosen}` : undefined} aria-describedby={`${id}-help`} value={search} autoComplete="off"
            placeholder={fields ? t('Find a field or a function') : t('Find a function')} onChange={({ target }) => { setSearch(target.value); setChosen(0); }} onKeyDown={onKeyDown} /></label>
        <ul id={id} role="listbox" aria-label={fields ? t('Fields and functions') : t('Functions')}>
          {shown.map((one, index) => (
            <li key={`${one.topic} ${one.id}`} role="presentation">
              {!isSearch && one.topic !== shown[index - 1]?.topic && <p className={styles['topic']} aria-hidden="true">{one.topic}</p>}
              <div id={`${id}-${index}`} role="option" aria-selected={index === chosen} className={names(styles['part'], index === chosen && styles['at'])}
                onPointerDown={(event) => { event.preventDefault(); }} onPointerMove={() => { setChosen(index); }} onClick={() => { setChosen(index); put(one); }}>
                <code>{one.label}</code><span>{one.help}</span>
              </div>
            </li>
          ))}
          {shown.length === 0 && <li role="presentation" className={styles['none']}>{t('Nothing found')}</li>}
        </ul>
        <p id={`${id}-help`} className={styles['help']}>{now?.example ? <Say text="Example: {formula}" formula={<code>{now.example}</code>} /> : now ? <Say text="Puts in {formula}" formula={<code>{now.text}</code>} />
          : t('Search for another word.')}</p>
      </div>
    </div>
  );
}
