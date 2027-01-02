import { useEffect, useMemo, useRef, useState } from 'react';
import { t, tCount } from '@toastable/shared';
import type { BaseDescription, Id, ReadCell, TableDescription } from '@toastable/shared';
import { CellEditor } from '../fields/CellEditor.tsx';
import { addressOf } from '../fields/addresses.ts';
import { isWritable } from '../fields/fieldTypes.ts';
import { guess } from '../fields/guess.ts';
import { lookOf } from '../fields/look.ts';
import type { After } from '../fields/types.ts';
import { press } from '../clicks/openClicks.ts';
import { showsComments } from '../comments/rights.ts';
import { Icon } from '../parts/Icon.tsx';
import { Failed, Loading } from '../parts/Loading.tsx';
import { Menu } from '../parts/Menu.tsx';
import type { MenuItem } from '../parts/Menu.tsx';
import { Sure } from '../parts/Sure.tsx';
import { showPart } from '../record/shownPart.ts';
import { useStore } from '../state/store.ts';
import { pendingKey } from '../table/Changes.ts';
import type { Changes } from '../table/Changes.ts';
import { zoneSign } from '../fields/zones.ts';
import { fieldSign, whyFixed, whyNoDelete, whyNoNew } from '../syncs/signs.ts';
import { useAdder } from '../table/adder.ts';
import { mayDuplicate } from '../table/duplicating.ts';
import { pendingRecords } from '../table/pendingRecords.ts';
import type { TableData } from '../table/TableData.ts';
import { recordColor } from '../table/recordColor.ts';
import { unsettled } from '../table/unsettled.ts';
import { cellMenu, groupMenu } from './cellMenu.ts';
import { CheckedBar } from './CheckedBar.tsx';
import { columnsBetween, columnsOf } from './columns.ts';
import type { GridConfig } from './columns.ts';
import { linkCopier } from './copyRecordLink.ts';
import { GridFooter } from './GridFooter.tsx';
import { GridHeader } from './GridHeader.tsx';
import type { HeaderActions } from './GridHeader.tsx';
import { GridRow, cellId } from './GridRow.tsx';
import { GroupLine, groupId } from './GroupLine.tsx';
import { Lines } from './lines.ts';
import type { Line } from './lines.ts';
import { blockOf, isIn, moved, only } from './selection.ts';
import type { Block, Spot } from './selection.ts';
import { FOOT, GROUP, HEAD, NUMBER, ROWS } from './sizes.ts';
import type { Asked } from './summaryText.ts';
import { useBlock } from './useBlock.ts';
import { useChecked } from './useChecked.ts';
import { useEditing } from './useEditing.ts';
import { useKeys } from './useKeys.ts';
import { useNewRecords } from './useNewRecords.ts';
import { usePointer } from './usePointer.ts';
import { useSelection } from './useSelection.ts';
import { useViewport } from './useViewport.ts';
import styles from './Grid.module.css';

interface GridProps {
  base: BaseDescription; table: TableDescription; data: TableData; changes: Changes; config: GridConfig; /** Something is typed into the search. */ isSearched?: boolean;
  header: Omit<HeaderActions, 'onSelect'>; /** null: nobody can choose sums here. */ onSummary: ((column: number, anchor: Element) => void) | null; onOpen: (recordId: Id<'record'>) => void;
}
const OVERSCAN = 320;
/** More than this many are only deleted after a question. */ const MANY = 100;
/** For every row with nothing on its way, so that saving one record draws one row. */ const NONE: ReadonlySet<string> = new Set();
export function Grid({ base, table, data, changes, config, isSearched = false, header, onSummary, onOpen }: GridProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<HTMLDivElement | null>(null);
  const viewport = useViewport(frame);
  const { head, opened, selects, error, isStale, isOutdated } = useStore(data.state);
  const { pending } = useStore(changes.state);
  const waiting = useMemo(() => pendingRecords(pending), [pending]);
  const { unsaved } = useStore(unsettled);
  const columns = useMemo(() => columnsOf(table, config.fields), [table, config.fields]);
  const looks = useMemo(() => columns.map(({ field }) => lookOf(field, base)), [columns, base]);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [filling, setFilling] = useState<Block | null>(null);
  const [menu, setMenu] = useState<{ at: Element | DOMRect; label: string; items: MenuItem[] } | null>(null);
  const [doomed, setDoomed] = useState<readonly string[] | null>(null);
  const mayCreate = table.permissions.includes('record.create');
  const mayCopy = mayDuplicate(table, base.id);
  const mayDelete = table.permissions.includes('record.delete');
  const height = ROWS[config.rowHeight];
  const lines = useMemo(() => new Lines({ count: head?.count ?? 0, groups: head?.groups ?? null, closed, heights: { record: height, group: GROUP }, canAdd: mayCreate }), [head, closed, height, mayCreate]);
  const checked = useChecked(data, lines, selects);
  // Once there it stays, because taking it away would move somebody who is at the very end.
  const hasRoom = useRef(false);
  hasRoom.current ||= checked.count > 0;
  const { selection, active, select, choose, chooseGroup, group, show, stayWith } = useSelection({ data, opened, lines, columns, scroller });
  const focus = (): void => { scroller.current?.focus({ preventScroll: true }); };
  const isEditing = useRef(false);
  // While something is edited, a cell that was refused elsewhere must not take the person away.
  const block = useBlock({ data, changes, base, table, sheet: { columns, looks, lines, mayCreate }, onShow: (spot) => { if (!isEditing.current) choose(only(spot)); } });
  const go = (after: After): void => {
    const by = { down: [1, 0], up: [-1, 0], right: [0, 1], left: [0, -1], stay: null, gone: null }[after];
    if (selection && by) choose(moved(selection, { rows: by[0] ?? 0, columns: by[1] ?? 0, extend: false }, lines, columns.length));
    if (after !== 'gone') focus();
  };
  const { editing, letGo, isKept, end, begin, handlersOf, tick } = useEditing({ table, data, changes, columns, block, activePlace: active?.place, onGo: go });

  isEditing.current = editing !== null;

  const pressed = ({ place, column }: Spot): boolean => {
    const [record, field] = [data.at(place), columns[column]?.field];
    if (!record || field?.type !== 'button') return false;
    press(field, record);
    return true;
  };
  const { ahead, add, duplicate } = useNewRecords({ table, data, changes, config, columns, block, isEditing: editing !== null, focus, active, letGo, select, stayWith, show, begin });
  useAdder(data, mayCreate ? () => { add(null); } : null);
  const remove = (ids: readonly string[]): void => { void block.run(async () => { await block.remove(ids); letGo(); checked.clear(); }); };
  /** Of the records with a tick, or of the one that was clicked. */
  const workOn = (one: string | null, column = 0) => {
    const ids = async (): Promise<string[]> => (one === null ? checked.ids() : [one]);
    return {
      onDuplicate: mayCopy ? () => { void block.run(async () => { if (await duplicate(await ids(), column)) checked.clear(); }); } : null,
      onDelete: mayDelete ? () => { void block.run(async () => { const chosen = await ids(); if (chosen.length > MANY && changes.canBringBack) setDoomed(chosen); else remove(chosen); }); } : null,
    };
  };
  const openRecord = (place: number): void => { const record = data.at(place); if (record) onOpen(record.id as Id<'record'>); };
  const hasComments = showsComments(base, table);
  const openComments = (place: number): void => { showPart('comments'); openRecord(place); };
  const toggleGroup = (key: string): void => { setClosed((before) => { const next = new Set(before); if (!next.delete(key)) next.add(key); return next; }); };
  const deepest = Math.max(0, ...(head?.groups ?? []).map(({ level }) => level));
  const addInto = (line: Extract<Line, { kind: 'group' }>): (() => void) | null => (mayCreate && line.group.level === deepest ? () => { add(line.group); } : null);
  const columnMenu = (): void => { const cell = active && document.getElementById(cellId(active.place, active.column)); if (active && cell) header.onMenu?.(active.column, cell); };

  /** `column`: undefined if the click was beside the cells. */
  const openMenu = (at: Element | DOMRect, place: number, column: number | undefined): void => {
    const record = data.at(place);
    if (!record) return;
    const [field, look] = column === undefined ? [] : [columns[column]?.field, looks[column]];
    const value = field && record.fields[field.id] as ReadCell | undefined;
    const count = checked.count > 0 && checked.has(record.id) ? checked.count : 1;
    setMenu({ at, label: t('Record'), items: cellMenu({
      onOpen: () => { openRecord(place); }, onCopyLink: linkCopier(table, record.id as Id<'record'>),
      onComments: hasComments ? () => { openComments(place); } : null, comments: record.comments, onAdd: mayCreate ? () => { add(null); } : null, count,
      isChecked: checked.has(record.id), onCheck: () => { checked.toggle(place, false); }, allChecked: checked.isAll, onCheckAll: checked.toggleAll,
      why: { edit: field && whyFixed(table, field.id), add: whyNoNew(table), remove: whyNoDelete(table) },
      // After the menu has given the focus back.
      onEdit: field && isWritable(field) && column !== undefined ? () => { requestAnimationFrame(() => { const spot = { place, column }; select(only(spot)); if (!tick(spot)) begin(spot, null); }); } : null,
      link: look ? addressOf(value, look) : null,
      onColumnMenu: header.onMenu && active && column !== undefined ? () => { requestAnimationFrame(columnMenu); } : null,
      ...workOn(count > 1 ? null : record.id, column),
    }) });
  };
  const keys = useKeys({
    selection, lines, columnCount: columns.length, page: Math.max(1, Math.floor((viewport.height - HEAD - FOOT) / height) - 2), block, choose, chooseGroup,
    group: group && { ...group, start: group.line.group.start, isClosed: group.line.isClosed, onToggle: () => { toggleGroup(group.key); }, onAdd: addInto(group.line) },
    onEdit: (start) => { if (active && !(start === null && (tick(active) || pressed(active)))) begin(active, start); }, onClose: () => { select(null); }, onCheck: () => { if (active) checked.toggle(active.place, false); },
    onOpen: () => { if (active) openRecord(active.place); }, onAdd: mayCreate ? () => { add(null); } : null, onColumnMenu: columnMenu, ahead,
  });
  const pointer = usePointer(scroller, {
    isActive: (spot) => active?.place === spot.place && active.column === spot.column && selection?.anchor.place === spot.place && selection.anchor.column === spot.column,
    onPick: (spot, extend) => { ahead.take(); end(); select(extend && selection ? { active: spot, anchor: selection.anchor } : only(spot)); }, onAgain: (spot) => { tick(spot); },
    onExtend: (spot) => { select((before) => (!before || (before.active.place === spot.place && before.active.column === spot.column) ? before : { ...before, active: spot })); },
    onEdit: (spot) => { if (columns[spot.column]?.field.type !== 'checkbox') begin(spot, null); }, onCheck: checked.toggle, onOpen: openRecord, onComments: openComments,
    onFillTo: ({ place }) => { if (selection) { const from = blockOf(selection); setFilling({ ...from, top: Math.min(from.top, place), bottom: Math.max(from.bottom, place) }); } },
    onFillEnd: () => { if (selection && filling) { void block.fill(blockOf(selection), filling); select({ anchor: { place: filling.top, column: filling.left },
      active: { place: filling.bottom, column: filling.right } }); } setFilling(null); },
  });

  const [first, last] = columnsBetween(columns, viewport.left - 200, viewport.left + viewport.width + 200);
  const inSight = lines.between(viewport.top - OVERSCAN, viewport.top + viewport.height + OVERSCAN);
  const seen = inSight.flatMap((line) => (line.kind === 'record' ? [line.place] : []));
  const [from, to] = [seen[0] ?? 0, (seen.at(-1) ?? 0) + 1];
  useEffect(() => { data.want(from, to); }, [data, from, to, opened]);
  if (!head) return error ? <Failed error={error} onRetry={() => { void data.reopen(); }} /> : <Loading />;

  const editPlace = editing && data.placeOf(editing.recordId);
  // Always drawn, however far one has scrolled: what has the focus, and what is edited.
  const extra = [active && lines.lineOf(active), group?.line, editPlace === null ? null : lines.lineOf({ place: editPlace })].filter((line) => line != null);
  const drawn = [...new Map([...inSight, ...extra].map((line) => [line.row, line])).values()];
  const chosen = filling ?? (selection && blockOf(selection));
  const asked: Asked[] = config.fields.flatMap(({ fieldId, summary }) => { const at = columns.findIndex(({ field }) => field.id === fieldId); return summary && columns[at]
    && looks[at] ? [{ field: columns[at].field, look: looks[at], kind: summary }] : []; });
  const right = (columns.at(-1)?.left ?? 0) + (columns.at(-1)?.width ?? 0);
  const fields = new Map(table.fields.map((field) => [field.id, field]));
  const editor = (): { at: number; node: React.ReactNode } | null => {
    const at = editing ? columns.findIndex(({ field }) => field.id === editing.field.id) : -1;
    const [record, column, look] = [editPlace === null ? null : data.at(editPlace), columns[at], looks[at]];
    if (!editing || !record || !column || !look) return null;
    const refused = unsaved.find(({ key }) => key === pendingKey(record.id, column.field.id));
    const kept = refused && guess(column.field, refused.edit.fields[column.field.id]);
    return { at, node: (
      <div data-editor="" className={styles['editor']}>
        <CellEditor key={`${editing.recordId} ${editing.field.id}`} field={column.field} look={look} value={kept === undefined ? record.fields[column.field.id] as ReadCell : kept} start={editing.start} place="cell"
          recordId={record.id} {...handlersOf(editing)} />
      </div>
    ) };
  };
  const open = editor();
  // The row that is edited keeps its key when it moves. Otherwise React would make a new one, with a new and empty editor.
  const keyOf = (place: number): string | number => (!editing || editPlace === editing.place ? place : place === editPlace ? editing.place : place === editing.place ? 'instead' : place);
  return (
    <div className={styles['frame']}>
      <div ref={(element) => { scroller.current = element; setFrame(element); }} role="grid" tabIndex={0} aria-label={table.name} aria-rowcount={lines.rows} aria-colcount={columns.length + 1} aria-multiselectable="true"
        aria-activedescendant={active && lines.lineOf(active) ? cellId(active.place, active.column) : group ? groupId(group.line.row) : undefined}
        className={styles['grid']} {...(editing ? {} : keys)} {...pointer}
        onContextMenu={(event) => {
          const target = event.target as Element;
          if (target.closest('[data-editor]')) return;
          const place = target.closest<HTMLElement>('[data-place]')?.dataset['place'];
          const column = target.closest<HTMLElement>('[data-column]')?.dataset['column'];
          if (place !== undefined) { event.preventDefault(); openMenu(new DOMRect(event.clientX, event.clientY, 0, 0), Number(place), column === undefined ? undefined : Number(column)); return; }
          // From the keyboard: the menu key or Shift+F10.
          if (target !== event.currentTarget || event.button === 2) return;
          const cell = document.getElementById(active ? cellId(active.place, active.column) : group ? groupId(group.line.row) : '');
          if (!cell) return;
          event.preventDefault();
          if (active) openMenu(cell, active.place, active.column);
          else if (group) setMenu({ at: cell, label: t('Group'), items: groupMenu({ isClosed: group.line.isClosed, onToggle: () => { toggleGroup(group.key); }, onAdd: addInto(group.line) }) });
        }}>
        <GridHeader signOf={(id) => fieldSign(table, id)} zoneOf={(field) => zoneSign(field, base)}
          columns={columns} first={first} last={last} right={right} sorted={new Map(config.sort.map(({ fieldId, direction }) => [fieldId, direction]))}
          allChecked={checked.isAll} onCheckAll={checked.toggleAll}
          actions={{ ...header, onSelect: (column, extend) => { const bottom = lines.step(0, lines.shown); if (bottom >= 0) select({ active: { place: lines.step(-1, 1),
            column }, anchor: { place: bottom, column: extend && selection ? selection.anchor.column : column } }); } }} />
        <div role="rowgroup" className={styles['body']} style={{ height: lines.height, minWidth: NUMBER + right + 80 }}>
          {drawn.map((line) => {
            if (line.kind === 'add') return <button key="add" type="button" tabIndex={-1} className={styles['add']} style={{ top: line.top, height: line.height }}
              onClick={() => { add(null); }}><span><Icon name="plus" size={14} />{t('New record')}</span></button>;
            if (line.kind === 'group') {
              const field = fields.get(config.group[line.group.level]?.fieldId as Id<'field'>);
              return <GroupLine key={line.key} line={line} field={field} look={field ? lookOf(field, base) : { as: 'text' }} columns={columns} first={first} last={last} asked={asked} isActive={group?.key === line.key}
                onToggle={() => { toggleGroup(line.key); }} onAdd={addInto(line)} />;
            }
            const { place } = line;
            const record = data.at(place);
            const isChosen = chosen !== null && isIn(chosen, { place, column: chosen.left });
            const isEdited = open !== null && place === editPlace;
            return (
              <GridRow key={keyOf(place)} record={record} place={place} row={line.row} top={line.top} height={line.height} columns={columns} looks={looks} size={height > 40 ? 'full' : 'line'} first={first} last={last}
                hue={recordColor(config, record)} pending={record && waiting.has(record.id) ? pending : NONE} from={isChosen ? chosen.left : -1} to={isChosen ? chosen.right : -1} active={active?.place === place ? active.column : -1}
                handle={chosen && !filling && chosen.bottom === place
                  && !editing ? chosen.right : -1} isChecked={record ? checked.has(record.id) : false} comments={hasComments ? record?.comments ?? 0 : 0} editorAt={isEdited ? open.at : -1} editor={isEdited ? open.node : null} />
            );
          })}
        </div>
        <GridFooter columns={columns} looks={looks} first={first} last={last} count={head.count} asked={asked} values={head.summaries} right={right} onChoose={onSummary} />
        {hasRoom.current && <div className={styles['room']} />}
      </div>
      {checked.count > 0 && <CheckedBar count={checked.count} onAll={checked.isAll ? null : checked.toggleAll} {...workOn(null)} onCopy={() => { void block.copyRecords(checked.records); }}
        onClear={checked.clear} onLeave={focus} />}
      <p role="status" className="unseen">{checked.count > 0 && tCount(checked.count, '{count} record chosen', '{count} records chosen')}</p>
      {head.count === 0 && <p className={styles['none']}>{isSearched ? t('The search finds nothing here.') : config.filter?.items.length ? t('No record fits the filter.') : t('No records yet.')}</p>}
      {!editing && (head.outside ? <p role="status" className={styles['hint']}>{t('The filter or the search doesn\'t fit this record. It goes out of sight when you choose another one.')}</p>
        : isStale && !isOutdated && isKept && <p role="status" className={styles['hint']}>{t('This record will move when you choose another one.')}</p>)}
      {menu && <Menu anchor={menu.at} label={menu.label} items={menu.items} onClose={() => { setMenu(null); focus(); }} />}
      {doomed && <Sure title={tCount(doomed.length, 'Delete {count} record?', 'Delete {count} records?')} text={t('They go to the trash, and you can bring them back from there or with "Undo".')}
        button={tCount(doomed.length, 'Delete {count} record', 'Delete {count} records')}
        onYes={() => { remove(doomed); return Promise.resolve(); }} onClose={() => { setDoomed(null); focus(); }} />}
    </div>
  );
}
