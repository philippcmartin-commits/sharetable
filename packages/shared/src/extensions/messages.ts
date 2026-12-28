import type { FramePicture } from './pictures.ts';
import type { ReadCell } from '../model/cells.ts';
import type { FieldType, SelectOption } from '../model/fields.ts';
import type { Group } from '../model/filterGroups.ts';
import type { Operator } from '../model/operators.ts';
import type { SettingValue } from './settings.ts';

/*
 * App and frame speak over one `MessagePort`. The app sends objects. The frame sends JSON as text, so that its size is known before anything is read
 * and a list can't claim to have four billion places. What a frame says is checked in `readMessage.ts`.
 */

/** Of what a frame may say. More than that ends it. */
export const FRAME_LIMITS = {
  /** Letters of one message. */ message: 1_000_000,
  /** In `windowMs`, all together. */ messages: 600, letters: 10_000_000, /** Opening a record or a file covers the screen. */ opens: 5, windowMs: 10_000,
  /** Open at the same time. */ lists: 50, asks: 50, /** Previews of files. */ pictures: 20,
  /** Of one list. */ records: 5000, /** Of one change. */ changed: 50,
  /** Of the text of an error. */ trouble: 2000, /** Errors that are passed on. The rest is dropped. */ troubles: 50,
} as const;

/** The key of a field from `extension.json`. Where several can be chosen, a number follows: `columns/0`. */
type FieldHandle = string;
export type Change = 'create' | 'update' | 'delete';

/** How the values of a field are drawn. A lookup looks like the field it looks at, a formula like its result. */
type DateFormat = 'iso' | 'local' | 'friendly' | 'us' | 'european';
export type CellLook =
  | { as: 'text' | 'url' | 'email' | 'phone' | 'checkbox' | 'option' | 'user' | 'record' | 'file' } | { as: 'longText'; rich: boolean }
  | { as: 'number'; /** null: as many digits as it has. */ precision: number | null } | { as: 'currency'; precision: number; symbol: string } | { as: 'percent'; precision: number }
  | { as: 'duration'; format: 'h:mm' | 'h:mm:ss' | 'h:mm:ss.S' } | { as: 'rating'; max: number }
  | { as: 'date'; format: DateFormat; /** The value is a moment (ISO, UTC). Its day in this time zone is meant. */ timeZone?: string } | { as: 'dateTime'; format: DateFormat; hour12: boolean; timeZone: string }
  | { as: 'button'; label: string; color: string };

export interface FrameField { handle: FieldHandle; name: string; type: FieldType; look: CellLook; /** What can be chosen, for selects. */ options: SelectOption[]; editable: boolean }
export interface FrameTable { key: string; name: string; fields: FrameField[]; may: Change[] }
/** `id` means nothing to the frame. It hands it back. */
export interface FrameRecord { id: string; fields: Record<FieldHandle, ReadCell> }
export interface FramePerson { id: string; name: string }
export interface FrameCondition { field: FieldHandle; operator: Operator; value?: unknown }
export interface FrameQuery { filter: Group<FrameCondition> | null; sort: { field: FieldHandle; direction: 'asc' | 'desc' }[]; search: string; limit: number }

/** What can change while an extension is open. */
export interface FrameSurroundings {
  tables: FrameTable[]; settings: Record<string, SettingValue>; person: FramePerson; theme: 'light' | 'dark'; timeZone: string;
}
export type ToFrame =
  | { kind: 'start'; code: string; css: string; now: FrameSurroundings }
  | { kind: 'now'; now: FrameSurroundings }
  /** Everything in the list, again each time something in it changes. `total`: null if it isn't known. */
  | { kind: 'records'; list: number; records: FrameRecord[]; hasMore: boolean; total: number | null }
  | { kind: 'noRecords'; list: number; text: string }
  /** `ids`: of the records that were made. */
  | { kind: 'done'; ask: number; ids: string[] }
  | { kind: 'refused'; ask: number; text: string }
  /** null: this file has no preview. */
  | { kind: 'picture'; ask: number; picture: FramePicture | null }
  /** The frame has to say the same. If it doesn't, it hangs. */
  | { kind: 'alive' };

export type FromFrame =
  | { kind: 'shown' } | { kind: 'alive' }
  | { kind: 'trouble'; text: string; file: string | null; line: number | null }
  /** Opens a list, or changes what an open one shows. `list`: a number that the frame chooses. */
  | { kind: 'watch'; list: number; table: string; query: FrameQuery }
  | { kind: 'leave'; list: number }
  | { kind: 'open'; table: string; record: string }
  /** Both only for a file that stands in an open list. The app shows it in its own window, where it can be downloaded. */
  | { kind: 'openFile'; table: string; record: string; field: FieldHandle; file: string }
  | { kind: 'picture'; ask: number; table: string; record: string; field: FieldHandle; file: string }
  | { kind: 'create'; ask: number; table: string; records: Record<FieldHandle, unknown>[] }
  | { kind: 'update'; ask: number; table: string; records: { id: string; fields: Record<FieldHandle, unknown> }[] }
  | { kind: 'delete'; ask: number; table: string; ids: string[] };
