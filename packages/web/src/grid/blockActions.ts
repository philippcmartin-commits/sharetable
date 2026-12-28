import type { ReadCell } from '@sharetable/shared';
import { isWritable } from '../fields/fieldTypes.ts';
import { textOf } from '../fields/format.ts';
import { itemsOf } from '../fields/look.ts';
import type { Look } from '../fields/look.ts';
import type { Edit } from '../table/Changes.ts';
import type { Known } from '../table/TableData.ts';
import type { Column } from './columns.ts';
import type { Lines } from './lines.ts';
import { holdsOf, readText, sameKind, writingsIn } from './pasteValues.ts';
import type { CopiedField } from './pasteValues.ts';
import type { Block } from './selection.ts';
import { fromTsv, toTsv } from './tsv.ts';

/** Everything that copying, pasting, filling and clearing need. */
export interface Sheet { /** Every record of the block has to be loaded. */ at: (place: number) => Known | null | undefined; columns: readonly Column[]; looks: readonly Look[]; lines: Lines; mayCreate: boolean }
/** Cells as they are, for pasting inside of ShareTable. Files and links keep what they point at. */
export interface Copied { fields: CopiedField[]; rows: (ReadCell | null)[][]; text: string[][] }
export const COPIED_TYPE = 'application/x-sharetable-cells';
/** More cells than this at once would only be an accident. */ export const MOST_CELLS = 200_000;

/** The text of a cell. Several entries are separated by commas, and one that has a comma itself stands in quotes. */
export function cellText(value: ReadCell | undefined, look: Look): string {
  const items = itemsOf(value).map((item) => textOf(item, look));
  return items.length < 2 ? items[0] ?? '' : items.map((item) => (/[",\n]/.test(item) ? `"${item.replaceAll('"', '""')}"` : item)).join(', ');
}
export function copyOf({ columns, looks }: Pick<Sheet, 'columns' | 'looks'>, records: readonly (Known | null)[], block: Pick<Block, 'left' | 'right'>): Copied {
  const chosen = columns.slice(block.left, block.right + 1);
  const values = records.map((record) => chosen.map(({ field }) => (record?.fields[field.id] ?? null) as ReadCell | null));
  return {
    fields: chosen.map(({ field }, index) => ({ id: field.id, type: field.type, tableId: field.tableId, ...holdsOf(looks[block.left + index] ?? { as: 'text' }) })), rows: values,
    text: values.map((row) => row.map((value, index) => cellText(value, looks[block.left + index] ?? { as: 'text' }))),
  };
}
export const plainText = (copied: Copied): string => toTsv(copied.text);
/** Without rows if there is nothing that could go into cells, for example a picture. */
export function pasted(text: string, own: string): { rows: unknown[][]; from: Copied | null } {
  // Any page can put something under our name on the clipboard.
  try {
    const from = JSON.parse(own) as Partial<Copied> | null;
    const isTable = (rows: unknown): boolean => Array.isArray(rows) && rows.length > 0 && rows.every((row) => Array.isArray(row) && row.length === from?.fields?.length);
    if (Array.isArray(from?.fields) && from.fields.length > 0 && isTable(from.text) && isTable(from.rows) && from.text?.length === from.rows?.length) return { rows: from.text as string[][], from: from as Copied };
  } catch { /* Then as text. */ }
  return { rows: text === '' ? [] : fromTsv(text), from: null };
}
export interface Planned { edits: Edit[]; created: Record<string, unknown>[]; /** Fields that can't be written. */ skipped: string[]; /** Rows without a record to go into. */ leftOut: number }
/** Which cell gets which value. A block that fits several times into the selection is repeated, like in a spreadsheet. */
export function planPaste({ columns, looks, lines, at, mayCreate }: Sheet, block: Block, { rows, from }: { rows: unknown[][]; from: Copied | null }): Planned {
  const height = rows.length;
  const width = Math.max(...rows.map((row) => row.length));
  const chosen = lines.places(block.top, block.bottom);
  const wide = block.right - block.left + 1;
  const rowCount = chosen.length > 0 && chosen.length % height === 0 ? chosen.length : height;
  const columnCount = wide % width === 0 ? wide : width;
  const targets = columns.slice(block.left, block.left + columnCount);
  const plan: Planned = { edits: [], created: [], skipped: targets.filter(({ field }) => !isWritable(field)).map(({ field }) => field.name), leftOut: 0 };
  const writing = writingsIn(rows);
  // A new record is empty where the pasted row has nothing. Only columns beside the pasted ones begin with their default value.
  const emptied = Object.fromEntries(targets.filter(({ field }, index) => isWritable(field) && rows.some((row) => row[index % width] === undefined)).map(({ field }) => [field.id, null]));
  let place = block.top;
  for (let row = 0; row < rowCount; row += 1) {
    const fields: Record<string, unknown> = {};
    for (const [index, column] of targets.entries()) {
      const source = index % width;
      if (!isWritable(column.field) || rows[row % height]?.[source] === undefined) continue;
      const copied = from?.fields[source];
      const itself = from && copied && sameKind(copied, from.rows[row % height]?.[source] ?? null, column.field);
      fields[column.field.id] = itself === undefined || !from ? readText(String(rows[row % height]?.[source]), column, looks[block.left + index] ?? { as: 'text' }, writing(source)) : itself;
    }
    const isBelow = row > 0 && lines.step(place, 1) === place;
    if (row > 0) place = lines.step(place, 1);
    if (Object.keys(fields).length === 0) continue;
    if (isBelow || lines.shown === 0) { if (mayCreate) plan.created.push({ ...emptied, ...fields }); else plan.leftOut += 1; continue; }
    const record = at(place);
    if (record) plan.edits.push({ id: record.id, fields }); else plan.leftOut += 1;
  }
  return plan;
}
/** The rows of the block below its first `height` ones get the values of those, again and again. */
export function planFill({ columns, lines, at }: Pick<Sheet, 'columns' | 'lines' | 'at'>, source: Block, target: Block): Planned {
  const places = lines.places(source.top, source.bottom);
  const chosen = columns.slice(source.left, source.right + 1).filter(({ field }) => isWritable(field));
  const isUp = target.top < source.top;
  const below = lines.places(target.top, target.bottom).filter((place) => place < source.top || place > source.bottom);
  const edits = (isUp ? below.toReversed() : below).flatMap((place, index) => {
    const from = at(places.at(isUp ? places.length - 1 - (index % places.length) : index % places.length) ?? -1);
    const record = at(place);
    return from && record && chosen.length > 0 ? [{ id: record.id, fields: Object.fromEntries(chosen.map(({ field }) => [field.id, from.fields[field.id] ?? null])) }] : [];
  });
  return { edits, created: [], skipped: [], leftOut: 0 };
}
export function planClear({ columns, lines, at }: Pick<Sheet, 'columns' | 'lines' | 'at'>, block: Block): Planned {
  const chosen = columns.slice(block.left, block.right + 1).filter(({ field }) => isWritable(field));
  const edits = lines.places(block.top, block.bottom).flatMap((place) => {
    const record = at(place);
    const filled = chosen.filter(({ field }) => (record?.fields[field.id] ?? null) !== null);
    return record && filled.length > 0 ? [{ id: record.id, fields: Object.fromEntries(filled.map(({ field }) => [field.id, null])) }] : [];
  });
  return { edits, created: [], skipped: [], leftOut: 0 };
}
