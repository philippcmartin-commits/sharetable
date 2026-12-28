import type { Field, Id, StoredCell, StoredRecord } from '@sharetable/shared';
import { cellOf, isEmptyCell } from '../cells/context.ts';
import type { LinkField } from '../memory/schema.ts';
import type { Reading } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { pairOfCopy, pairOfSource } from './pairs.ts';
import { syncsBeside } from './rows.ts';
import type { Sync, SyncField } from './rows.ts';
import { plainCell } from './shapes.ts';

type RecordId = Id<'record'>;
/** A field that is there on both sides. */
export interface Column {
  field: SyncField; source: Field; copy: Field; /** For a link: the sync of what it links to. */ beside: Sync | null;
  /** The other end of the link belongs to a sync that rests. Both ends change together, so nothing comes from the source until that one goes on. */ isHeld: boolean;
  /** Changes in the copy go to the source, by this sync or by that of the other end. */ goesBack: boolean;
}
/** A linked record that is there on both sides. */
interface LinkPair { sourceId: RecordId; copyId: RecordId }

/**
 * The fields of a record as one text for each side. Two sides are equal when their texts are. A link says the records of the source, and only those
 * that both sides have at this moment: one that is still missing on the other side is no difference. Made for one look at the two bases.
 */
export class Values {
  readonly columns: readonly Column[];
  readonly #source: Reading;
  readonly #copy: Reading;
  readonly #files = new Map<string, readonly [string, string] | null>();

  constructor(sync: Sync, source: Reading, copy: Reading) {
    this.#source = source; this.#copy = copy;
    const beside = sync.fields.some((field) => field.how === 'link') ? syncsBeside(source.db, sync) : [];
    this.columns = sync.fields.flatMap((field): Column[] => {
      const [from, to] = [source.schema.fields.get(field.sourceId), copy.schema.fields.get(field.copyId)];
      if (!from || !to) return [];
      if (field.how !== 'link') return [{ field, source: from, copy: to, beside: null, isHeld: false, goesBack: field.goesBack }];
      // What it leads to can be in the trash of one side, or not be synced any more. Then nothing is moved until the shapes have been settled.
      const other = to.type === 'link' ? beside.find((one) => one.copy.tableId === to.options.tableId) : undefined;
      if (to.type !== 'link' || from.type !== 'link' || other?.source.tableId !== from.options.tableId) return [];
      const end = other.fields.find(({ copyId }) => copyId === to.options.reverseFieldId);
      const isResting = other.reason !== null;
      return [{ field, source: from, copy: to, beside: other, isHeld: end !== undefined && isResting, goesBack: field.goesBack || (end?.goesBack === true && !isResting) }];
    });
  }

  ofSource(record: StoredRecord, column: Column): string {
    const { field, source, copy } = column;
    const cell = cellOf(record, source);
    if (field.how === 'link') return textOf(this.linksOfSource(column, cell));
    if (field.how === 'files') return this.#filesText(cell);
    return plainText(field.how === 'same' ? cell : plainCell(source, copy, cell, this.#source.context));
  }
  ofCopy(record: StoredRecord, column: Column): string {
    const cell = cellOf(record, column.copy);
    if (column.field.how === 'link') return textOf(this.linksOfCopy(column, cell));
    return column.field.how === 'files' ? this.#filesText(cell) : plainText(cell);
  }
  /** For fields that are neither links nor files. */
  cellForCopy(record: StoredRecord, { field, source, copy }: Column): StoredCell {
    const cell = cellOf(record, source);
    return field.how === 'same' ? cell : plainCell(source, copy, cell, this.#source.context);
  }

  linksOfSource({ beside }: Column, cell: StoredCell): LinkPair[] {
    return ((cell ?? []) as RecordId[]).flatMap((id) => {
      const pair = beside && pairOfSource(this.#source.db, beside.id, id);
      return pair && !pair.gone && this.#copy.record(beside.copy.tableId, pair.copyId) ? [{ sourceId: id, copyId: pair.copyId }] : [];
    });
  }
  linksOfCopy({ beside }: Column, cell: StoredCell): LinkPair[] {
    return ((cell ?? []) as RecordId[]).flatMap((id) => {
      const pair = beside && pairOfCopy(this.#copy.db, beside.id, id);
      return pair && !pair.gone && this.#source.record(beside.source.tableId, pair.sourceId) ? [{ sourceId: pair.sourceId, copyId: id }] : [];
    });
  }

  /** The same content with the same name counts as the same file. */
  fileText(id: Id<'attachment'>): string { const file = this.#file(id); return file ? JSON.stringify(file) : ''; }
  #filesText(cell: StoredCell): string {
    const files = ((cell ?? []) as Id<'attachment'>[]).map((id) => this.#file(id)).filter((file) => file !== null);
    return files.length === 0 ? '' : JSON.stringify(files);
  }
  #file(id: string): readonly [string, string] | null {
    const known = this.#files.get(id);
    if (known !== undefined) return known;
    const row = prepared(this.#source.db, 'SELECT sha256, filename FROM attachments WHERE id = ?').get(id);
    const file = row ? [String(row['sha256']), String(row['filename'])] as const : null;
    this.#files.set(id, file);
    return file;
  }
}
const plainText = (cell: StoredCell): string => (isEmptyCell(cell) ? '' : JSON.stringify(cell));
/** Each side has an order of its own. */
const textOf = (links: readonly LinkPair[]): string => links.map(({ sourceId }) => sourceId).sort().join(',');

/** What a link cell gets: `wanted`, in the order the cell has already, and what the other side doesn't know of. One that takes a single record has no room for both. */
export function mergedLinks(field: LinkField, now: readonly RecordId[], known: ReadonlySet<RecordId>, wanted: readonly RecordId[]): RecordId[] {
  const wants = new Set(wanted);
  if (field.options.single && wanted.length > 0) return [wanted.find((id) => now.includes(id)) ?? wanted[0]!];
  const has = new Set(now);
  return [...now.filter((id) => wants.has(id) || !known.has(id)), ...wanted.filter((id) => !has.has(id))];
}
