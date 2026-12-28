import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { TableData } from '../table/TableData.ts';
import type { Column } from './columns.ts';
import type { Lines, Stop } from './lines.ts';
import { followed, only } from './selection.ts';
import type { Selection, Spot } from './selection.ts';
import { FOOT, HEAD, NUMBER } from './sizes.ts';

/** The head of a group that has the focus, with the column to go on in. */
export interface GroupSpot { key: string; column: number }
/** What is chosen: cells, or the head of a group. It stays with its record and its fields, wherever they move. */
export function useSelection({ data, opened, lines, columns, scroller }: { data: TableData; opened: number; lines: Lines; columns: readonly Column[]; scroller: RefObject<HTMLElement | null> }) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [group, setGroup] = useState<GroupSpot | null>(null);
  const groupLine = group && lines.lineOf({ key: group.key });

  /** Scrolls as far as needed. */
  const show = (stop: Stop, column?: number): void => {
    const [element, line, wide] = [scroller.current, lines.lineOf(stop), column === undefined ? undefined : columns[column]];
    if (!element || !line) return;
    const { top, height } = line;
    const visible = element.clientHeight - HEAD - FOOT;
    if (top < element.scrollTop) element.scrollTop = top; else if (top + height > element.scrollTop + visible) element.scrollTop = top + height - visible;
    if (!wide || wide.isPrimary) return;
    const frozen = columns[0]?.isPrimary && innerWidth >= 700 ? columns[0].width : 0;
    const room = element.clientWidth - NUMBER;
    if (wide.left - frozen < element.scrollLeft) element.scrollLeft = wide.left - frozen;
    else if (wide.left + wide.width > element.scrollLeft + room) element.scrollLeft = Math.min(wide.left - frozen, wide.left + wide.width - room);
  };
  const select = (next: Selection | null | ((before: Selection | null) => Selection | null)): void => { setGroup(null); setSelection(next); };
  const choose = (next: Selection): void => { select(next); show(next.active, next.active.column); };
  const chooseGroup = (next: GroupSpot): void => { setSelection(null); setGroup(next); show({ key: next.key }); };

  // The chosen cell stays on its record when the list is new, also if that is at another place now.
  const activeId = useRef<string | null>(null);
  const active = selection?.active ?? null;
  useEffect(() => { if (active) activeId.current = data.at(active.place)?.id ?? null; }, [active, data]);
  useEffect(() => {
    const place = activeId.current === null ? null : data.placeOf(activeId.current);
    setSelection((before) => (!before || (place !== null && place === before.active.place) ? before : place === null ? (before.active.place < lines.shown ? only(before.active) : null) : only({ ...before.active, place })));
  }, [opened, data]); // eslint-disable-line react-hooks/exhaustive-deps
  // And on its field when a column comes, goes or moves. Otherwise the next key would write into the column beside it.
  const drawn = useRef(columns);
  useLayoutEffect(() => {
    const [before, after] = [drawn.current, columns].map((all) => all.map(({ field }) => field.id));
    drawn.current = columns;
    if (before && after && before.join() !== after.join()) setSelection((now) => now && followed(now, before, after));
  }, [columns]);
  return {
    selection, active, select, choose, chooseGroup, group: groupLine?.kind === 'group' && group ? { ...group, line: groupLine } : null,
    show: (spot: Spot): void => { show(spot, spot.column); },
    /** The record that the selection stays with. */ stayWith: (id: string): void => { activeId.current = id; },
  };
}
