import { useLayoutEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import { IconButton } from '../../parts/Button.tsx';
import type { IconName } from '../../parts/Icon.tsx';
import { ticked } from '@sharetable/shared';
import { RichText } from '../../parts/RichText.tsx';
import type { CellEditorProps } from '../types.ts';
import { marked } from './marking.ts';
import type { Mark } from './marking.ts';
import { useWritten } from './useWritten.ts';
import styles from './Editors.module.css';

const TOOLS: readonly { mark: Mark; icon: IconName; label: string; key?: string }[] = [
  { mark: 'bold', icon: 'bold', label: t('Bold (Ctrl+B)'), key: 'b' }, { mark: 'italic', icon: 'italic', label: t('Italic (Ctrl+I)'), key: 'i' }, { mark: 'heading', icon: 'text', label: t('Heading') },
  { mark: 'list', icon: 'multiSelect', label: t('List') }, { mark: 'ticks', icon: 'checkbox', label: t('Tick list') }, { mark: 'link', icon: 'link', label: t('Link (Ctrl+K)'), key: 'k' },
];
/** Formatted text in the detail of a record: read until someone clicks into it. Ticks can be set without that. */
export function RichTextEditor(props: CellEditorProps) {
  const { field, value, onSave } = props;
  const [isOpen, setOpen] = useState(false);
  const text = typeof value === 'string' ? value : '';
  if (isOpen) return <Writing {...props} onSave={(next, after) => { onSave(next, after); setOpen(false); }} onClose={(after) => { props.onClose(after); setOpen(false); }} />;
  return (
    <div className={styles['read']} onClick={(event) => { if (!(event.target as Element).closest('a, input, button') /* no text */ && getSelection()?.isCollapsed !== false) setOpen(true); }}>
      {text && <RichText text={text} onTick={(line, done) => { onSave(ticked(text, line, done), 'stay'); }} />}
      <button type="button" className={text ? styles['change'] : styles['nothing']} aria-label={t('Write in {field}', { field: field.name })} onClick={() => { setOpen(true); }}>{text ? t('Edit') : t('Write something')}</button>
    </div>
  );
}
function Writing({ field, value, start, onSave, onClose }: CellEditorProps) {
  const area = useRef<HTMLTextAreaElement>(null);
  const chosen = useRef<[number, number] | null>(null);
  const { text, write, onKeyDown, onBlur } = useWritten({ old: typeof value === 'string' ? value : '', field, start, place: 'record', onSave, onClose, manyLines: true, read: (written) => ({ value: written === '' ? null : written }) });
  useLayoutEffect(() => { if (chosen.current && area.current) area.current.setSelectionRange(...chosen.current); chosen.current = null; }, [text]);
  const put = (mark: Mark): void => {
    if (!area.current) return;
    const next = marked({ text, from: area.current.selectionStart, to: area.current.selectionEnd }, mark);
    chosen.current = [next.from, next.to];
    write(next.text);
    area.current.focus();
  };
  return (
    <div className={styles['writing']}>
      {/* A click on a tool must not take the focus out of the text, that would save and close it. */}
      <div role="toolbar" aria-label={t('Formatting')} onPointerDown={(event) => { event.preventDefault(); }}>{TOOLS.map(({ mark, icon, label }) => <IconButton key={mark} icon={icon} label={label}
        tabIndex={-1} onClick={() => { put(mark); }} />)}</div>
      <textarea ref={area} className={styles['long']} aria-label={field.name} value={text} autoFocus rows={8} onChange={({ target }) => { write(target.value); }} onBlur={onBlur}
        onFocus={({ target }) => { target.setSelectionRange(target.value.length, target.value.length); }}
        onKeyDown={(event) => {
          const tool = (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey ? TOOLS.find(({ key }) => key === event.key.toLowerCase()) : undefined;
          if (tool) { event.preventDefault(); event.stopPropagation(); put(tool.mark); } else onKeyDown(event);
        }} />
    </div>
  );
}
