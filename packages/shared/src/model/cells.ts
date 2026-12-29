import type { Id } from './ids.ts';
import type { FieldType } from './fields.ts';

/** Shown instead of a value when a formula fails. */
export interface CellError { error: 'ERROR' | 'CIRCULAR' | 'DIV_ZERO' | 'NAN'; message: string }

/**
 * What is stored per type. An empty cell is null and its key is left out of the stored JSON.
 * Select cells store option IDs, user cells user IDs, so renaming never touches records.
 * Link cells are not in the record's JSON. They live in the `links` table and are read from there.
 */
interface StoredCells {
  text: string; longText: string; number: number; currency: number; percent: number;
  /** Seconds. */ duration: number;
  rating: number; checkbox: true;
  singleSelect: Id<'option'>; multiSelect: Id<'option'>[];
  /** YYYY-MM-DD */ date: string;
  /** ISO, UTC */ dateTime: string;
  singleUser: Id<'user'>; multiUser: Id<'user'>[];
  attachment: Id<'attachment'>[];
  url: string; email: string; phone: string;
  link: Id<'record'>[];
  lookup: LookupItem[]; rollup: Scalar | CellError; count: number; formula: Scalar | Scalar[] | CellError;
  autonumber: number;
  /** Only of one that opens an address. */ button: string | CellError;
  createdTime: string; modifiedTime: string; createdBy: Id<'user'>; modifiedBy: Id<'user'>;
}

export type Scalar = string | number | boolean;
export interface LookupItem { recordId: Id<'record'>; value: Scalar | Scalar[] | CellError }
export type StoredCell = StoredCells[FieldType] | null;

/** What the API, scripts and automations read. The shapes match what scripts in use expect. */
export interface ReadSelect { id: Id<'option'>; name: string; color: string }
/** Without the address: whoever can read a record need not know it. */
export interface ReadUser { id: Id<'user'>; name: string }
export interface ReadLink { id: Id<'record'>; name: string }
export interface ReadAttachment { id: Id<'attachment'>; filename: string; type: string; size: number; url: string }
export interface ReadLookup { linkedRecordId: Id<'record'>; value: ReadCell }
export type ReadCell =
  | Scalar | null | CellError | Scalar[]
  | ReadSelect | ReadSelect[] | ReadUser | ReadUser[] | ReadLink[] | ReadAttachment[] | ReadLookup[];

export interface StoredRecord {
  id: Id<'record'>; tableId: Id<'table'>; number: number;
  /** Goes up by one with every saved change. A result that changes only because time passed doesn't count. */ revision: number;
  cells: Record<Id<'field'>, StoredCell>;
  createdAt: string; createdBy: Id<'user'> | null;
  modifiedAt: string; modifiedBy: Id<'user'> | null;
  /** Last direct edit of single fields, only for those a formula asks about. */ editedAt?: Record<Id<'field'>, string>;
}
