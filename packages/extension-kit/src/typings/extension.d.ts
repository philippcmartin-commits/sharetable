/**
 * What the code of an extension can import. An extension names tables and fields only by the keys of its `extension.json`; which table and field that is, is
 * chosen by whoever adds it to a page or a base. The guide with an example is `docs/extensions.md`.
 */
declare module '@sharetable/extension' {
  import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

  export type Scalar = string | number | boolean;
  /** A chosen option. To write one, give its `id`, or a list of them where several can be chosen. */
  export interface Option { id: string; name: string; color: string }
  export interface Person { id: string; name: string }
  /** To write links, give a list of record ids. */
  export interface LinkedRecord { id: string; name: string }
  /** Only its description. An extension never gets the file itself, but a small picture of it: `FilePreview`, `useFilePreview`. */
  export interface FileInfo { id: string; filename: string; type: string; size: number }
  export interface CellError { error: 'ERROR' | 'CIRCULAR' | 'DIV_ZERO' | 'NAN'; message: string }
  /**
   * By type of field: text, url, email, phone: string. number, currency, percent (0.5 is 50 %), duration (seconds), rating: number. checkbox: true or null.
   * date: '2026-12-25'. dateTime: ISO in UTC. Selects: Option or Option[]. People: Person or Person[]. Links: LinkedRecord[]. Files: FileInfo[]. Empty: null.
   */
  export type Value = Scalar | null | CellError | Scalar[] | Option | Option[] | Person | Person[] | LinkedRecord[] | FileInfo[] | { linkedRecordId: string; value: Value }[];

  /** `handle`: the key from extension.json. Where several fields can be chosen (`many`), a number follows: 'columns/0'. */
  export interface Field { handle: string; name: string; type: string; /** What can be chosen, for selects. */ options: Option[]; editable: boolean }
  export interface Table { key: string; name: string; fields: Field[]; may: ('create' | 'update' | 'delete')[] }
  /** `fields` has the values by handle: `record.fields.title`. `id` is only for handing back. */
  export interface RecordItem { id: string; table: string; fields: Record<string, any> }

  export interface Condition {
    field: string;
    /**
     * Text: is, isNot, contains, doesNotContain. Numbers and dates: is, isNot, lt, lte, gt, gte; dates also isWithin. checkbox: is. One option or person: is, isNot, isAnyOf,
     * isNoneOf. Several, and links: hasAnyOf, hasAllOf, hasNoneOf, isExactly, each with a list of ids. All but checkbox: isEmpty, isNotEmpty, without a value.
     */
    operator: 'is' | 'isNot' | 'contains' | 'doesNotContain' | 'isEmpty' | 'isNotEmpty' | 'lt' | 'lte' | 'gt' | 'gte' | 'isAnyOf' | 'isNoneOf' | 'hasAnyOf' | 'hasAllOf' | 'hasNoneOf' | 'isExactly'
      | 'isWithin' | 'fileNameContains' | 'fileTypeIs';
    /**
     * Dates: `{ mode: 'today' }`, `{ mode: 'daysAgo', days: 7 }`, `{ mode: 'exactDate', date: '2026-12-25' }`;
     * with isWithin `{ mode: 'thisWeek' }`, `{ mode: 'nextDays', days: 14 }`. The person: `{ actor: 'currentUser' }`.
     */
    value?: unknown;
  }
  export interface ConditionGroup { match: 'all' | 'any'; items: (Condition | ConditionGroup)[] }
  export interface RecordOptions {
    /** A list means: all of them. */ filter?: Condition[] | ConditionGroup | null;
    /** 'due', or '-due' for the other way round, or a list. */ sort?: string | { field: string; direction: 'asc' | 'desc' }[];
    /** Looks in all fields that the extension has of this table. */ search?: string;
    /** How many at first, and how many more with each `loadMore()`. 100 if left out, at most 5000 in the end. */ limit?: number;
  }
  export interface RecordList {
    records: RecordItem[]; /** Also while other conditions are looked up. `records` still has the ones from before. */ isLoading: boolean;
    error: string | null; hasMore: boolean; loadMore: () => void; /** null: not known. */ total: number | null;
  }
  /** The records of a table, kept up to date: also changes by others appear by themselves. */
  export function useRecords(table: string, options?: RecordOptions): RecordList;

  /** Each fails with an Error whose message can be shown. Values that are undefined are left out; null empties a cell. */
  export function useCreate(table: string): { (values: Record<string, unknown>): Promise<string>; (values: readonly Record<string, unknown>[]): Promise<string[]> };
  export function useUpdate(table: string): { (id: string, values: Record<string, unknown>): Promise<void>; (records: readonly { id: string; fields: Record<string, unknown> }[]): Promise<void> };
  export function useDelete(table: string): (ids: string | readonly string[]) => Promise<void>;
  /** Whether the person may do that here. With a field: whether that field can be changed. Hide or disable what is not allowed. */
  export function may(table: string, change: 'create' | 'update' | 'delete', field?: string): boolean;

  export function useTable(key: string): Table;
  /** null: nobody has chosen a field for this key. */
  export function useField(table: string, key: string): Field | null;
  /** All fields that were chosen for a key with `many`. */
  export function useFields(table: string, key: string): Field[];
  /** The settings from extension.json with the values for this place. */
  export function useSettings<T extends Record<string, Scalar> = Record<string, Scalar>>(): T;
  export function usePerson(): Person;
  /** The classes `dark:…` of Tailwind follow it by themselves. */
  export function useTheme(): 'light' | 'dark';
  /** Opens the record in the app, over the extension. */
  export function openRecord(table: string, id: string): void;

  /** All files in a field, also in a lookup of files. */
  export function filesOf(record: RecordItem, field: string): FileInfo[];
  /** A small picture of a file, or a tile with its kind. Asked for when it comes near the screen. Give it a size: `className="h-32"`. */
  export function FilePreview(props: { record: RecordItem; field: string; file: FileInfo; alt?: string; className?: string }): ReactNode;
  /** The same without a part: an address for `<img src>`, at most 640 pixels. It is null for files without a preview (Office, SVG, ZIP) and as long as it is drawn. null: don't ask yet. */
  export function useFilePreview(at: { record: RecordItem; field: string; file: FileInfo } | null): { address: string | null; isLoading: boolean; error: string | null };
  /** Shows the file in a window of the app, where people can also download it. For a click, not by itself. */
  export function openFile(at: { record: RecordItem; field: string; file: FileInfo }): void;

  /** Draws the value of any field as the app does. */
  export function CellValue(props: { record: RecordItem; field: string } | { field: Field; value: Value | undefined }): ReactNode;
  /** A value as text, for comparing, sorting or a title. */
  export function textOf(field: Field, value: Value | undefined): string;
  export function Button(props: ButtonHTMLAttributes<HTMLButtonElement> & { look?: 'main' | 'plain' | 'quiet' | 'danger' }): ReactNode;
  export function Input(props: InputHTMLAttributes<HTMLInputElement> & { label?: string }): ReactNode;
  export function Select(props: SelectHTMLAttributes<HTMLSelectElement> & { label?: string; options?: readonly { value: string; label: string }[] }): ReactNode;
  /** Shown as long as it is drawn: `{isOpen && <Dialog title="New" onClose={close}>…</Dialog>}`. */
  export function Dialog(props: { title: string; onClose: () => void; children: ReactNode }): ReactNode;
}
declare module '*.svg' { /** An address for `<img src>`. */ const address: string; export default address; }
