import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { ClipboardEvent, KeyboardEvent } from 'react';
import { t } from '@sharetable/shared';
import type { Expression } from '@sharetable/shared';
import { names } from '../../look/names.ts';
import { IconButton } from '../../parts/Button.tsx';
import { Dialog } from '../../parts/Dialog.tsx';
import { Button } from '../../parts/Button.tsx';
import { sameContent } from '../../drafts/sameContent.ts';
import { CARRIED, carriedPieces } from './carried.ts';
import type { Target } from './fitting.ts';
import { itemOf, shapeOfField } from './shapes.ts';
import { expressionFrom, isPill, piecesOf } from './pieces.ts';
import type { Piece } from './pieces.ts';
import { Pills, fill, insertAt, lineBreak, pillNodes, rangeIn, read, rename, skipBlank } from './pillDom.ts';
import { PillMenu } from './PillMenu.tsx';
import { pillName, pillText } from './pillNames.ts';
import type { Scope } from './scope.ts';
import { ValuePicker } from './ValuePicker.tsx';
import styles from './Values.module.css';

interface Props {
  /** Read out; what stands above it says it for those who see. */ label: string; scope: Scope; target: Target; value: Expression | null | undefined; onChange: (value: Expression | null) => void;
  /** Several lines. */ long?: boolean; placeholder?: string; describedBy?: string | undefined;
}
/** Text with pills in it, which stand for values from the automation. */
export function ValueField({ long = false, ...props }: Props) {
  const [isLarge, setLarge] = useState(false);
  return (
    <>
      {!isLarge && <Editable {...props} long={long} onLarge={long ? () => { setLarge(true); } : null} />}
      {isLarge && (
        <Dialog title={props.label} size="l" onClose={() => { setLarge(false); }} onSubmit={() => { setLarge(false); }} actions={<Button look="main" type="submit">{t('Done')}</Button>}>
          <Editable {...props} long isTall onLarge={null} />
        </Dialog>
      )}
    </>
  );
}
interface Open { anchor: Element; pill: HTMLElement | null }
function Editable({ label, scope, target, value, onChange, long, isTall = false, placeholder = '', describedBy, onLarge }: Props & { long: boolean; isTall?: boolean; onLarge: (() => void) | null }) {
  const field = useRef<HTMLDivElement>(null);
  const pills = useRef(new Pills());
  /** What stands in the field now. Only something else from outside draws it again, or the cursor would jump. */
  const shown = useRef<{ value: Expression | null | undefined; scope: Scope } | null>(null);
  const cursor = useRef<Range | null>(null);
  const [picking, setPicking] = useState<Open | null>(null);
  const [menu, setMenu] = useState<Open | null>(null);
  const kind = target.takes === 'field' && itemOf(shapeOfField(target.field, scope.base)).is === 'number' ? 'number' : target.takes === 'field' || target.takes === 'text' || target.takes === 'receivers' ? 'text' : 'value';
  const pillFor = useCallback((expression: Expression) => pills.current.make(expression, pillName(expression, scope), { pill: styles['pill'] ?? '', broken: styles['broken'] ?? '',
    from: styles['from'] ?? '' }), [scope]);
  useLayoutEffect(() => {
    const now = shown.current;
    if (!field.current || (now && now.scope === scope && sameContent(now.value ?? null, value ?? null))) return;
    if (now && sameContent(now.value ?? null, value ?? null)) { rename(field.current, pills.current, pillFor); shown.current = { value, scope }; return; }
    const hadFocus = document.activeElement === field.current;
    fill(field.current, piecesOf(value), pillFor);
    if (hadFocus) { const end = document.createRange(); end.selectNodeContents(field.current); end.collapse(false); getSelection()?.removeAllRanges(); getSelection()?.addRange(end); }
    shown.current = { value, scope };
  }, [value, scope, pillFor]);

  const changed = (): void => {
    if (!field.current) return;
    const next = expressionFrom(read(field.current, pills.current), kind);
    if (sameContent(next, shown.current?.value ?? null)) return;
    shown.current = { value: next, scope };
    onChange(next);
  };
  const insert = (pieces: readonly Piece[]): void => {
    if (!field.current) return;
    insertAt(field.current, cursor.current, pieces.flatMap((piece) => (isPill(piece) ? pillNodes(pillFor(piece)) : [document.createTextNode(long ? piece : piece.replace(/\s*[\r\n]+\s*/g, ' '))])));
    cursor.current = rangeIn(field.current);
    changed();
  };
  const pick = (expression: Expression): void => {
    const old = picking?.pill;
    setPicking(null);
    field.current?.focus();
    if (old) { old.replaceWith(pillFor(expression)); changed(); return; }
    insert([expression]);
  };
  const openPicker = (): void => { if (field.current) { cursor.current = rangeIn(field.current) ?? cursor.current; setPicking({ anchor: field.current, pill: null }); } };
  const pillAt = (from: EventTarget): HTMLElement | null => (from as Element).closest<HTMLElement>('[data-pill]');
  const remove = (pill: HTMLElement): void => {
    const place = document.createRange();
    place.setStartBefore(pill);
    pill.remove();
    field.current?.focus();
    getSelection()?.removeAllRanges();
    getSelection()?.addRange(place);
    changed();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const pill = pillAt(event.target);
    if (pill) {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setMenu({ anchor: pill, pill }); }
      if (event.key === 'Backspace' || event.key === 'Delete') { event.preventDefault(); remove(pill); }
      return;
    }
    if (event.altKey && event.key === 'ArrowDown') { event.preventDefault(); openPicker(); return; }
    if (event.key === 'Enter') { event.preventDefault(); if (long && field.current) { insertAt(field.current, rangeIn(field.current), [lineBreak()]); changed(); } return; }
    if (event.key === 'Backspace' || event.key === 'ArrowLeft') skipBlank(-1);
    if (event.key === 'Delete' || event.key === 'ArrowRight') skipBlank(1);
  };
  const copy = (event: ClipboardEvent): void => {
    const range = field.current && rangeIn(field.current);
    if (!range || range.collapsed) return;
    event.preventDefault();
    const pieces = read(range.cloneContents(), pills.current);
    event.clipboardData.setData('text/plain', pieces.map((piece) => (isPill(piece) ? pillText(pillName(piece, scope)) : piece)).join(''));
    event.clipboardData.setData(CARRIED, JSON.stringify(pieces));
    if (event.type === 'cut') { range.deleteContents(); changed(); }
  };
  return (
    <div className={names(styles['frame'], isTall && styles['tall'], long && styles['long'])}>
      <div ref={field} role="textbox" contentEditable="plaintext-only" suppressContentEditableWarning
        aria-label={label} aria-multiline={long} aria-describedby={describedBy} aria-keyshortcuts="Alt+ArrowDown"
        data-placeholder={placeholder} data-empty={value ? undefined : ''} tabIndex={0} spellCheck={long} className={styles['text']}
        onInput={changed} onKeyDown={onKeyDown} onCopy={copy} onCut={copy}
        onBeforeInput={(event) => { const { inputType } = event.nativeEvent as InputEvent; if (inputType === 'historyUndo' || inputType === 'historyRedo') event.preventDefault(); }}
        onPaste={(event) => {
          event.preventDefault();
          if (field.current) cursor.current = rangeIn(field.current);
          insert(carriedPieces(event.clipboardData.getData(CARRIED)) ?? [event.clipboardData.getData('text/plain').replaceAll('\r\n', '\n')]);
        }}
        onDrop={(event) => { event.preventDefault(); }}
        onBlur={() => { if (field.current) cursor.current = rangeIn(field.current) ?? cursor.current; }}
        onClick={(event) => { const pill = pillAt(event.target); if (pill) setMenu({ anchor: pill, pill }); }} />
      <span className={styles['buttons']}>
        <IconButton icon="bolt" label={t('Insert a value from the automation into {label} (Alt+Down)', { label })} aria-haspopup="dialog" aria-expanded={picking !== null} onClick={openPicker} />
        {onLarge && <IconButton icon="expand" label={t('Write {label} in a larger window', { label })} onClick={onLarge} />}
      </span>
      {picking && <ValuePicker anchor={picking.anchor} scope={scope} target={target} onPick={pick} onClose={() => { setPicking(null); }} />}
      {menu?.pill && <PillMenu anchor={menu.anchor} scope={scope} expression={pills.current.expression(menu.pill)} onClose={() => { setMenu(null); }}
        onChange={(next) => { if (menu.pill) { menu.pill.replaceWith(pillFor(next)); changed(); } }} onOther={() => { setPicking(menu); }} onRemove={() => { if (menu.pill) remove(menu.pill); }} />}
    </div>
  );
}
