import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { t } from '@sharetable/shared';
import type { BaseDescription } from '@sharetable/shared';
import { CellView } from '../../fields/CellView.tsx';
import { Button, IconButton } from '../../parts/Button.tsx';
import { COPY_BY_HAND, copyText } from '../../parts/copyText.ts';
import { say } from '../../parts/Toasts.tsx';
import type { Line } from './lines.ts';
import { RecordLink } from './RecordLink.tsx';
import { cutOf } from './stepLines.ts';
import styles from './Readable.module.css';

/** Of a text that are shown before somebody asks for more. */
const [MOST_TEXT, MOST_ROWS] = [400, 8];
/** The first part of a long text. null: it is short enough to stand there whole. */
const startOf = (text: string): string | null => {
  const start = text.slice(0, MOST_TEXT).split('\n').slice(0, MOST_ROWS).join('\n').trimEnd();
  return start.length < text.trimEnd().length ? start : null;
};

/** Something a step read or gave, as lines with names. `value`: the same as it is, for copying. */
export function Given({ title, value, lines, base }: { title: string; value: unknown; lines: readonly Line[]; base: BaseDescription }) {
  const place = useRef<HTMLDivElement>(null);
  const cut = cutOf(value);
  const copy = (): void => {
    void copyText(cut ? cut.start : typeof value === 'string' ? value : JSON.stringify(value, null, 2), place.current).then((isDone) => {
      if (isDone) say(cut ? t('The part that was kept is copied.') : t('Copied.')); else say(COPY_BY_HAND, { bad: true, topic: 'copy' });
    });
  };
  return (
    <section className={styles['given']} aria-label={title}>
      <header><h4>{title}</h4><IconButton icon="copy" label={t('Copy "{title}"', { title })} onClick={copy} /></header>
      <div ref={place}>
        {cut ? <><p className={styles['note']}>{t('Shortened: this had {all} characters, and the history keeps the first {kept}.', { all: cut.length, kept: cut.start.length })}</p><LongText text={cut.start} isCode /></>
          : typeof value === 'string' ? <LongText text={value} isCode /> : <Lines lines={lines} base={base} isTop />}
      </div>
    </section>
  );
}
/** `whole`: how all of it is drawn, if not as text. */
function LongText({ text, whole = text, isCode = false }: { text: string; whole?: ReactNode; isCode?: boolean }) {
  const [isOpen, setOpen] = useState(false);
  const start = startOf(text);
  const shown = start === null || isOpen ? whole : `${start}…`;
  return (
    <>
      {isCode ? <pre tabIndex={0}>{shown}</pre> : <span className={isOpen && whole !== text ? undefined : styles['text']}>{shown}</span>}
      {start !== null && <> <Button look="quiet" aria-expanded={isOpen} onClick={() => { setOpen(!isOpen); }}>{isOpen ? t('Show less') : t('Show all {number} characters', { number: text.length })}</Button></>}
    </>
  );
}
function Lines({ lines, base, isTop = false }: { lines: readonly Line[]; base: BaseDescription; isTop?: boolean }) {
  return <ul className={styles['lines']}>{lines.map((line, index) => <li key={index}><OneLine line={line} base={base} isTop={isTop} /></li>)}</ul>;
}
function OneLine({ line: { name, text, inside, cell, record }, base, isTop }: { line: Line; base: BaseDescription; isTop: boolean }) {
  // The fields and the conditions are what somebody looks for. Lists, which say how many they have, open one by one.
  const [isOpen, setOpen] = useState(isTop && text === null);
  if (inside.length > 0) {
    // Only what is open is drawn: a list can have a hundred records with all their fields.
    return <details open={isOpen} onToggle={(event) => { setOpen(event.currentTarget.open); }}><summary><b>{name}</b> {text}</summary>{isOpen && <Lines lines={inside} base={base} isTop={isTop && text === null} />}</details>;
  }
  if (record) return <div><b>{name}</b> <RecordLink base={base} tableId={record.tableId} id={record.id} name={text ?? t('A record')} /></div>;
  const drawn = cell && <CellView value={cell.value} look={cell.look} size="full" />;
  // Only a text can be too long for its place.
  const isShort = drawn !== undefined && (typeof cell?.value !== 'string' || startOf(cell.value) === null);
  return <div className={isShort ? styles['cell'] : undefined}><b>{name}</b> {isShort ? <span>{drawn}</span> : <LongText text={text ?? ''} whole={drawn} />}</div>;
}
