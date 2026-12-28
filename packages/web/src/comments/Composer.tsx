import { useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { t } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { names } from '../look/names.ts';
import { Button } from '../parts/Button.tsx';
import { FormError } from '../parts/FormError.tsx';
import { say } from '../parts/Toasts.tsx';
import { useSubmit } from '../parts/useSubmit.ts';
import { peopleOf } from '../state/people.ts';
import { Authors } from './authors.ts';
import { arrived, dropDraft, hasChanged, keepDraft, keptDraft, keyFor, useDraft } from './drafts.ts';
import { leftOf, mention, peopleFor, sent, typed, wordAt } from './mentioning.ts';
import type { Draft, Person } from './mentioning.ts';
import styles from './Composer.module.css';

/** Where a comment is written. "@" offers people, Ctrl+Enter sends. `place`: where the draft is kept. `onSend` gets the text with IDs, and a key for trying again. `onDone`: it is sent, and nothing more was written meanwhile. */
export function Composer({ baseId, label, button, place, isFocused = false, onSend, onDone, onCancel }: {
  baseId: Id<'base'>; label: string; button: string; place: string; isFocused?: boolean; onSend: (text: string, idempotencyKey: string) => Promise<unknown>; onDone?: () => void; onCancel?: () => void;
}) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const draft = useDraft(place);
  const authors = useContext(Authors);
  const [people, setPeople] = useState<readonly Person[]>(authors);
  const [cursor, setCursor] = useState<number | null>(null);
  const [at, setAt] = useState(0);
  const wanted = useRef<number | null>(null);
  const word = cursor === null ? null : wordAt(draft.text, cursor);
  const offered = word ? peopleFor(people, word.word) : [];
  const isAsking = word !== null;
  useEffect(() => {
    if (!isAsking) return undefined;
    let isHere = true;
    peopleOf(baseId).then((all) => { if (isHere) setPeople(all); }, () => { if (isHere) setPeople(authors); });
    return () => { isHere = false; };
  }, [isAsking, baseId, authors]);
  useLayoutEffect(() => {
    if (wanted.current === null) return;
    field.current?.setSelectionRange(wanted.current, wanted.current);
    wanted.current = null;
  });
  const change = (next: Draft): void => { keepDraft(place, { ...next, ...(draft.before === undefined ? {} : { before: draft.before }) }); };
  const pick = (person: Person | undefined): void => {
    if (!person || !word || cursor === null) return;
    const result = mention(draft, word.from, cursor, person);
    wanted.current = result.cursor;
    change(result.draft); setCursor(null);
    field.current?.focus();
  };
  const { busy, submit, error } = useSubmit(async () => {
    if (draft.text.trim() === '') return;
    const text = sent(draft);
    await onSend(text, keyFor(place, text));
    arrived(place);
    // Nobody waits with writing until an answer is there.
    const now = keptDraft(place);
    const isChange = now.before !== undefined;
    const left = isChange && now.text !== draft.text ? { ...now, before: draft.text } : leftOf(now, draft);
    if (left.text === '') { dropDraft(place); onDone?.(); } else keepDraft(place, left);
  });
  const cancel = onCancel && ((): void => {
    if (hasChanged(draft)) say(t('What you wrote was thrown away.'), { action: { label: t('Undo'), run: () => { keepDraft(place, draft); } } });
    dropDraft(place);
    onCancel();
  });
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.nativeEvent.isComposing) return;
    if (offered.length > 0) {
      const to = { ArrowDown: at + 1, ArrowUp: at - 1 }[event.key];
      if (to !== undefined) { event.preventDefault(); event.stopPropagation(); setAt((to + offered.length) % offered.length); return; }
      if ((event.key === 'Enter' && !event.ctrlKey && !event.metaKey) || event.key === 'Tab') { event.preventDefault(); pick(offered[at]); return; }
      if (event.key === 'Escape') { event.preventDefault(); setCursor(null); return; }
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); submit(); }
    if (event.key === 'Escape' && cancel) { event.preventDefault(); cancel(); }
  };
  const look = (): void => { setCursor(field.current?.selectionStart ?? null); setAt(0); };
  return (
    <div className={styles['composer']}>
      <textarea ref={field} aria-label={label} placeholder={label} rows={2} maxLength={10_000} value={draft.text} autoFocus={isFocused} role="combobox" aria-expanded={offered.length > 0} aria-autocomplete="list"
        aria-controls={offered.length > 0 ? id : undefined} aria-activedescendant={offered[at] ? `${id}-${at}` : undefined}
        onChange={({ target }) => { change(typed(draft, target.value, target.selectionStart)); setCursor(target.selectionStart); setAt(0); }} onClick={look} onKeyDown={onKeyDown} onBlur={() => { setCursor(null); }} />
      {offered.length > 0 && (
        <ul id={id} role="listbox" aria-label={t('People')}>
          {offered.map((person, index) => (
            <li key={person.id} id={`${id}-${index}`} role="option" aria-selected={index === at} className={names(index === at && styles['at'])}
              onPointerDown={(event) => { event.preventDefault(); pick(person); }} onPointerMove={() => { setAt(index); }}>{person.name}</li>
          ))}
        </ul>
      )}
      <FormError>{error}</FormError>
      <div className={styles['actions']}>
        <span>{t('@ mentions someone. Ctrl+Enter sends.')}</span>
        {cancel && <Button look="quiet" onClick={cancel}>{t('Cancel')}</Button>}
        <Button look="main" busy={busy} disabled={draft.text.trim() === ''} onClick={submit}>{button}</Button>
      </div>
    </div>
  );
}
