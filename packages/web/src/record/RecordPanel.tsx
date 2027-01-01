import { useContext, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { t } from '@toastable/shared';
import type { BaseDescription, Id, PageSource, ReadCell, TableDescription } from '@toastable/shared';
import { isByLink } from '../api/linkDoor.ts';
import { textOf } from '../fields/format.ts';
import { itemsOf, lookOf } from '../fields/look.ts';
import type { GridConfig } from '../grid/columns.ts';
import { names } from '../look/names.ts';
import { IconButton } from '../parts/Button.tsx';
import { Empty, Failed, Loading } from '../parts/Loading.tsx';
import { MenuButton } from '../parts/Menu.tsx';
import { copyText } from '../parts/copyText.ts';
import { Say } from '../parts/Say.tsx';
import { useMedia } from '../parts/useMedia.ts';
import { say, tell } from '../parts/Toasts.tsx';
import { useStore } from '../state/store.ts';
import { whyNoDelete } from '../syncs/signs.ts';
import type { Changes } from '../table/Changes.ts';
import { mayDuplicate, saidOfCopies } from '../table/duplicating.ts';
import { saveCell } from '../table/saveCell.ts';
import type { Known, TableData } from '../table/TableData.ts';
import { Comments } from '../comments/Comments.tsx';
import { showsComments } from '../comments/rights.ts';
import { UndoButtons } from '../view/UndoButtons.tsx';
import { ArrangingContext } from './arranging.ts';
import { LinkByHand } from './LinkByHand.tsx';
import { HistoryList } from './HistoryList.tsx';
import { RecordFields } from './RecordFields.tsx';
import { useHidden } from './useHidden.ts';
import type { Typed } from './useHidden.ts';
import { useKeptRecord } from './useKeptRecord.ts';
import { recordLook as look, showPart } from './shownPart.ts';
import type { RecordPart } from './shownPart.ts';
import styles from './RecordPanel.module.css';

const PARTS: readonly { id: RecordPart; name: string }[] = [{ id: 'fields', name: t('Fields') }, { id: 'comments', name: t('Comments') }, { id: 'history', name: t('History') }];

interface RecordPanelProps {
  base: BaseDescription; table: TableDescription; shown: GridConfig['fields'];
  /** On a page: which fields stand beside each other. */ rows?: PageSource['rows']; data: TableData; changes: Changes; recordId: Id<'record'>; /** In a base: whose conditions decide which fields are shown. */ viewId?: Id<'view'>;
  onOpen: (recordId: Id<'record'>) => void; onClose: () => void;
  /** The list that it was opened from, if `data` is another one: a page of an interface can show its records on a page of their own. */ list?: TableData;
  /** Nothing around it takes a change back. */ hasUndo?: boolean; /** Stands above the record. */ news?: ReactNode;
  /** It is all there is on the page, and not beside a list. */ isWhole?: boolean;
}
export default function RecordPanel({ base, table, shown, rows, data, changes, recordId, viewId, onOpen, onClose, list = data, hasUndo = false, news, isWhole = false }: RecordPanelProps) {
  const { followed } = useStore(data.state);
  const { isWide: isWideByHand } = useStore(look);
  const isSmall = useMedia('(max-width: 699px)');
  const isWide = isWhole ? !isSmall : isWideByHand;
  useStore(list.state);
  const [isByHand, setByHand] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const isHere = useRef<string | null>(null);
  useEffect(() => { isHere.current = recordId; return () => { isHere.current = null; }; }, [recordId]);
  useEffect(() => { data.follow(recordId); }, [data, recordId]);
  useEffect(() => () => { data.follow(null); }, [data]);
  // The heading, so that a screen reader says which record this is. Leaving gives the focus back.
  useEffect(() => {
    const back = document.activeElement;
    return () => { if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, [recordId]);
  const arranging = useContext(ArrangingContext);
  useEffect(() => arranging?.opened(), [arranging]);

  const { record, isKept } = useKeptRecord(followed?.id === recordId ? followed.record : undefined, recordId);
  const [typed, setTyped] = useState<Typed | null>(null);
  const hidden = useHidden({ base, table, shown, viewId }, record, typed);
  const primary = table.fields.find(({ id }) => id === table.primaryFieldId);
  const [first] = record && primary ? itemsOf(record.fields[primary.id] as ReadCell) : [];
  const name = first !== undefined && primary ? textOf(first, lookOf(primary, base)) : record ? t('Unnamed record') : '';
  const go = (by: number): void => {
    const from = list.placeOf(recordId);
    const to = from === null ? -1 : from + by;
    if (to < 0 || to >= (list.state.get().head?.count ?? 0)) return;
    tell(list.fetch([to]).then(([next]) => { if (next) onOpen(next.id as Id<'record'>); }));
  };
  const place = list.placeOf(recordId);
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') { event.preventDefault(); onClose(); }
    if (event.altKey && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) { event.preventDefault(); go(event.key === 'ArrowDown' ? 1 : -1); }
  };
  const isError = followed?.id === recordId && followed.error !== null;
  return (
    <aside className={names(styles['panel'], isWide && styles['wide'], isWhole && styles['whole'])} aria-label={t('Record')} onKeyDown={onKeyDown}>
      <header>
        {!isWhole && <IconButton icon="up" label={t('Previous record (Alt+Up)')} disabled={place === null || place === 0} onClick={() => { go(-1); }} />}
        {!isWhole && <IconButton icon="down" label={t('Next record (Alt+Down)')} disabled={place === null || place + 1 >= (list.state.get().head?.count ?? 0)} onClick={() => { go(1); }} />}
        <h2 ref={heading} tabIndex={-1}>{name}</h2>
        {hasUndo && table.permissions.includes('record.update') && <UndoButtons changes={changes} />}
        {!isWhole && <span className={styles['widen']}><IconButton icon="expand" label={isWide ? t('Beside the view') : t('Over the view')} pressed={isWide}
          onClick={() => { look.set((now) => ({ ...now, isWide: !now.isWide })); }} /></span>}
        <MenuButton label={t('More for this record')} items={[
          ...(isByLink(base.id) ? [] : [{ label: t('Copy link'), icon: 'link' as const, onSelect: () => { void copyText(location.href).then((isDone) => { if (isDone) say(t('Link copied')); else setByHand(true); }); } }]),
          ...(record && mayDuplicate(table, base.id) ? [{ label: t('Duplicate record'), icon: 'copy' as const, onSelect: () => {
            tell(changes.duplicate([recordId]).then(async ({ records: [copy], leftOut }) => {
              const entry = changes.state.get().undo.at(-1);
              if (copy) { await list.reopen(copy.id as Id<'record'>); onOpen(copy.id as Id<'record'>); }
              say(saidOfCopies(table, 1, leftOut), { topic: 'change', action: { label: t('Undo'), run: () => { tell(changes.undo(entry).then(() => { if (copy && isHere.current === copy.id) onOpen(recordId); })); } } });
            }));
          } }] : []),
          ...(record && table.permissions.includes('record.delete') ? [{ label: t('Delete record'), icon: 'trash' as const, danger: true, line: true, onSelect: () => {
            if (changes.canBringBack) onClose();
            tell(changes.remove([recordId]).then((isDone) => {
              if (!isDone) return;
              const entry = changes.state.get().undo.at(-1);
              void list.reopen();
              if (!changes.canBringBack) { onClose(); say(t('1 record deleted'), { topic: 'change' }); return; }
              say(t('1 record moved to the trash'), { topic: 'change', action: { label: t('Undo'), run: () => { tell(changes.undo(entry)); } } });
            }));
          } }] : record && whyNoDelete(table) ? [{ label: t('Delete record'), icon: 'trash' as const, line: true, why: whyNoDelete(table), onSelect: () => {} }] : []),
        ]} />
        <IconButton icon="cross" label={t('Close (Escape)')} onClick={onClose} />
      </header>
      {news}
      {isKept && <p role="alert" className={styles['kept']}><Say text="<b>This record isn't here any more.</b> It was deleted, or you can't see it now. Copy what you still need." b={(words) => <strong>{words}</strong>} /></p>}
      {record ? <Parts key={recordId} base={base} table={hidden.size > 0 ? { ...table, fields: table.fields.filter(({ id }) => !hidden.has(id)) } : table} record={record} isWide={isWide} fields={(
        <RecordFields base={base} table={table} shown={shown} rows={rows} hidden={hidden} onTyped={setTyped} record={record} mayChange={table.permissions.includes('record.update')}
          onLeave={() => { heading.current?.focus({ preventScroll: true }); }}
          onSave={(field, value, ifRevision) => { tell(saveCell(changes, recordId, field, value, ifRevision)); }} />
      )} /> : isError ? <Failed error={followed.error} onRetry={() => { data.follow(null); data.follow(recordId); }} />
        : record === null ? <Empty title={t('This record isn\'t here')}><p>{t('It was deleted, or you can\'t see it.')}</p></Empty> : <Loading />}
      {isByHand && <LinkByHand onClose={() => { setByHand(false); }} />}
    </aside>
  );
}
/** `table`: without the fields that a condition hides. Beside the view one part at a time, over the view the fields on the left and the rest on the right. */
function Parts({ base, table, record, isWide, fields }: { base: BaseDescription; table: TableDescription; record: Known; isWide: boolean; fields: ReactNode }) {
  const { part } = useStore(look);
  const id = useId();
  const canComment = showsComments(base, table);
  const parts = PARTS.filter((one) => (one.id !== 'fields' || !isWide) && (one.id !== 'comments' || canComment) && (one.id !== 'history' || !isByLink(base.id)));
  const now = parts.some((one) => one.id === part) ? part : parts[0]?.id;
  const onKeyDown = (event: KeyboardEvent): void => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    const next = by && parts[parts.findIndex((one) => one.id === now) + by];
    if (!next) return;
    showPart(next.id);
    document.getElementById(`${id}-${next.id}`)?.focus();
  };
  return (
    <div className={styles['parts']}>
      {isWide && <div className={styles['side']}>{fields}</div>}
      <div className={styles['tabbed']}>
        <div role="tablist" aria-label={t('Parts of the record')} className={styles['tabs']} onKeyDown={onKeyDown}>
          {parts.map((one) => (
            <button key={one.id} id={`${id}-${one.id}`} type="button" role="tab" aria-selected={one.id === now} aria-controls={`${id}-panel`} tabIndex={one.id === now ? 0 : -1}
              onClick={() => { showPart(one.id); }}>{one.name}</button>
          ))}
        </div>
        <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${now}`} className={styles['part']}>
          {now === 'fields' && fields}
          {now === 'comments' && <Comments place={{ baseId: base.id, tableId: table.id, recordId: record.id as Id<'record'> }}
            rights={{ canWrite: table.permissions.includes('comment.create'), canManage: table.permissions.includes('access.manage') }} />}
          {now === 'history' && <HistoryList base={base} table={table} record={record} />}
        </div>
      </div>
    </div>
  );
}
