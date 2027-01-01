import { IN_A_ROW, rowsOf } from '@toastable/shared';
import type { Id, PageSource } from '@toastable/shared';
import { inRows } from '../../../record/rows.ts';

type FieldId = Id<'field'>;
export type Rows = readonly (readonly FieldId[])[];
/** A place, said by a field that is there: in a row of its own above or below the row of `by`, or beside `by` in that row. */
export interface Beside { by: FieldId; side: 'above' | 'below' | 'left' | 'right' }

/**
 * The rows as the settings have them now. Until somebody has put a field somewhere, those on the screen (`drawn`) say the order. What this person can't see
 * isn't on the screen, and stays behind the field that it follows on the page.
 */
export function rowsNow(source: Pick<PageSource, 'fields' | 'rows'>, drawn: Rows): Rows {
  const shown = source.fields.filter((field) => field.shown).map(({ fieldId }) => fieldId);
  if (source.rows) return inRows(shown.map((id) => ({ id })), source.rows).map((row) => row.map(({ id }) => id));
  const rows = rowsOf({ rows: drawn.map((row) => [...row]) }, (id) => shown.includes(id)).rows ?? [];
  shown.forEach((id, index) => {
    if (rowWith(rows, id) >= 0) return;
    const before = shown[index - 1];
    rows.splice(before === undefined ? 0 : rowWith(rows, before) + 1, 0, [id]);
  });
  return rows;
}
/** Which fields this person sees. The others are in the rows too, but no gap on the screen tells of them. */
type IsSeen = (id: FieldId) => boolean;
const all: IsSeen = () => true;
export const seenIn = (rows: Rows, isSeen: IsSeen): Rows => rowsOf({ rows: rows.map((row) => [...row]) }, isSeen).rows ?? [];
const isSame = (a: Rows, b: Rows): boolean => JSON.stringify(a) === JSON.stringify(b);
const rowWith = (rows: Rows, id: FieldId): number => rows.findIndex((row) => row.includes(id));

/** With this field at another place, or added there. The same rows if that changes nothing, or if the row is full. Fields that aren't seen make room, and get a row of their own below. */
export function placed(rows: Rows, id: FieldId, { by, side }: Beside, isSeen = all): Rows {
  const at = rowWith(rows, by);
  const row = rows[at];
  if (!row) return rows;
  const isInside = side === 'left' || side === 'right';
  if (isInside && (by === id || (!row.includes(id) && row.filter(isSeen).length >= IN_A_ROW))) return rows;
  const left = rows.map((one) => one.filter((other) => other !== id));
  const inside = left[at] ?? [];
  const joined = inside.toSpliced(inside.indexOf(by) + (side === 'right' ? 1 : 0), 0, id);
  const isTooLong = joined.length > IN_A_ROW;
  const next = isInside ? left.toSpliced(at, 1, ...(isTooLong ? [joined.filter((one) => one === id || isSeen(one)), joined.filter((one) => one !== id && !isSeen(one))] : [joined])) : left.toSpliced(at + (side === 'below' ? 1 : 0), 0, [id]);
  const full = seenIn(next, all);
  return isSame(full, rows) ? rows : full;
}

export type Way = 'up' | 'down' | 'left' | 'right';
/**
 * One step with the keyboard. Left and right follow the reading order: through a row, out of it into one of its own, and from there into the next. Up and down
 * leave a row at once, and pass over whole rows. Each step is one on the screen, so what isn't seen is passed over.
 */
export function stepped(rows: Rows, id: FieldId, way: Way, isSeen = all): Rows {
  const seen = seenIn(rows, isSeen);
  const at = rowWith(seen, id);
  const row = seen[at];
  if (!row) return rows;
  const put = (to: Beside): Rows => placed(rows, id, to, isSeen);
  const isBack = way === 'up' || way === 'left';
  const besideRow = seen[at + (isBack ? -1 : 1)];
  if (row.length > 1) {
    const next = way === 'left' || way === 'right' ? row[row.indexOf(id) + (isBack ? -1 : 1)] : undefined;
    return put(next ? { by: next, side: isBack ? 'left' : 'right' } : { by: id, side: isBack ? 'above' : 'below' });
  }
  const next = isBack ? besideRow?.at(-1) : besideRow?.[0];
  if (!besideRow || !next) return rows;
  const joins = (way === 'left' || way === 'right') && besideRow.length < IN_A_ROW;
  return put({ by: next, side: joins ? (isBack ? 'right' : 'left') : isBack ? 'above' : 'below' });
}
/** For the words about it. Counted from 1. */
export function placeIn(rows: Rows, id: FieldId): { row: number; rows: number; at: number; beside: number } {
  const at = rowWith(rows, id);
  return { row: at + 1, rows: rows.length, at: (rows[at]?.indexOf(id) ?? 0) + 1, beside: rows[at]?.length ?? 0 };
}

export interface Box { left: number; right: number; top: number; bottom: number }
/** So much of a row at its top and bottom means "between the rows". The rest is for the places beside its fields. */
const EDGE = 0.3;
/** Where something would land that is held at this point. `boxes`: of the fields on the screen, some of which can stand below each other although they share a row. */
export function placeAt(rows: Rows, id: FieldId, boxes: ReadonlyMap<string, Box>, { x, y }: { x: number; y: number }): Beside | null {
  const all = rows.map((row) => row.flatMap((one) => { const box = boxes.get(one); return box ? [{ id: one, box }] : []; })).filter((row) => row.length > 0)
    .map((cells) => ({ cells, top: Math.min(...cells.map(({ box }) => box.top)), bottom: Math.max(...cells.map(({ box }) => box.bottom)) }));
  const away = ({ top, bottom }: { top: number; bottom: number }): number => Math.max(top - y, y - bottom, 0);
  const row = all.toSorted((a, b) => away(a) - away(b))[0];
  const [first, last] = [row?.cells[0], row?.cells.at(-1)];
  if (!row || !first || !last) return null;
  const between = (isBelow: boolean): Beside => ({ by: first.id, side: isBelow ? 'below' : 'above' });
  const isFull = row.cells.length >= IN_A_ROW && !row.cells.some((cell) => cell.id === id);
  if (isFull || away(row) > 0) return between(y > (row.top + row.bottom) / 2);
  const isStacked = last !== first && last.box.top >= first.box.bottom - 1;
  const [upper, lower] = isStacked ? [first.box, last.box] : [row, row];
  if (y < upper.top + (upper.bottom - upper.top) * EDGE) return between(false);
  if (y > lower.bottom - (lower.bottom - lower.top) * EDGE) return between(true);
  const from = ({ box }: { box: Box }): number => Math.hypot(Math.max(box.left - x, x - box.right, 0), Math.max(box.top - y, y - box.bottom, 0));
  const cell = row.cells.toSorted((a, b) => from(a) - from(b))[0] ?? first;
  const isAlone = !row.cells.some((other) => other !== cell && other.box.top < cell.box.bottom && other.box.bottom > cell.box.top);
  const isAfter = isStacked && isAlone ? y > (cell.box.top + cell.box.bottom) / 2 : x > (cell.box.left + cell.box.right) / 2;
  return { by: cell.id, side: isAfter ? 'right' : 'left' };
}
