import type { Id, StoredRecord } from '@sharetable/shared';
import { compileFilter } from '../filter/compile.ts';
import type { Reading } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { pairOfCopy, pairOfSource, printOf } from './pairs.ts';
import type { Pair, Prints } from './pairs.ts';
import type { Side, Sync } from './rows.ts';
import { Values } from './values.ts';
import type { Column } from './values.ts';

type RecordId = Id<'record'>;
/** One record of the source and its copy. One of the two can be missing. */
export interface Couple { readonly sourceId: RecordId | null; readonly copyId: RecordId | null; readonly pair: Pair | null }
export function coupleOf(db: Reading['db'], sync: Sync, side: Side, id: RecordId): Couple {
  const pair = side === 'source' ? pairOfSource(db, sync.id, id) : pairOfCopy(db, sync.id, id);
  return pair ? { sourceId: pair.sourceId, copyId: pair.copyId, pair } : { sourceId: side === 'source' ? id : null, copyId: side === 'copy' ? id : null, pair: null };
}
export const keyOf = ({ sourceId, copyId }: Couple): RecordId => (sourceId ?? copyId)!;

/** What has to happen on one side. `fields`: the ones that get another value there. */
export interface Step { do: 'create' | 'restore' | 'trash' | 'fields'; fields: readonly Column[] }
const NO_FIELDS: readonly Column[] = [];

/** Both bases at one moment, compared with how each field looked when they were equal the last time. Changes nothing. */
export class Comparison {
  readonly values: Values;
  readonly #sync: Sync;
  readonly #source: Reading;
  readonly #copy: Reading;
  readonly #matches: (record: StoredRecord) => boolean;

  constructor(sync: Sync, source: Reading, copy: Reading) {
    this.values = new Values(sync, source, copy);
    this.#sync = sync; this.#source = source; this.#copy = copy;
    this.#matches = sync.conditions ? compileFilter(sync.conditions, { ...source.context, userId: null, usersInMyGroups: new Set(), nowMs: source.nowMs, guards: true }) : () => true;
  }
  sourceOf({ sourceId }: Couple): StoredRecord | undefined { return sourceId ? this.#source.record(this.#sync.source.tableId, sourceId) : undefined; }
  copyOf({ copyId }: Couple): StoredRecord | undefined { return copyId ? this.#copy.record(this.#sync.copy.tableId, copyId) : undefined; }
  /** Whether the record belongs into the copy. */
  belongs(couple: Couple): boolean { const record = this.sourceOf(couple); return record !== undefined && this.#matches(record); }

  /** For the source, from what people changed in the copy. */
  toSource(couple: Couple): Step | null {
    const { mayCreate, mayDelete } = this.#sync;
    const [source, copy, { pair }] = [this.sourceOf(couple), this.copyOf(couple), couple];
    const make: Step = { do: 'create', fields: this.#goingBack() };
    if (!pair) return copy && mayCreate ? make : null;
    if (!copy) return source && mayDelete && !pair.gone ? { do: 'trash', fields: NO_FIELDS } : null;
    if (source) {
      if (pair.gone) return null;
      return withFields(this.#goingBack().filter((column) => {
        const [there, here] = [this.values.ofSource(source, column), this.values.ofCopy(copy, column)];
        return there !== here && printIn(pair.prints, column) === printOf(there);
      }));
    }
    // Somebody brought the copy back that the sync had taken out.
    if (!pair.gone) return null;
    if (isInTrash(this.#source, pair.sourceId)) return mayDelete ? { do: 'restore', fields: NO_FIELDS } : null;
    return mayCreate ? make : null;
  }

  /** For the copy. Asked after the source has what people changed in the copy, so whatever still differs is as the source has it. */
  toCopy(couple: Couple): Step | null {
    const [source, copy, { pair }] = [this.sourceOf(couple), this.copyOf(couple), couple];
    if (!source || !this.#matches(source)) return pair && copy ? { do: 'trash', fields: NO_FIELDS } : null;
    if (!pair) return { do: 'create', fields: this.values.columns };
    if (!copy) return { do: 'restore', fields: this.values.columns };
    return withFields(this.differing(pair, source, copy));
  }
  /** Fields that the copy has to take from the source. */
  differing(pair: Pair, source: StoredRecord, copy: StoredRecord): Column[] {
    return this.values.columns.filter((column) => {
      if (column.isHeld) return false;
      const [there, here] = [this.values.ofSource(source, column), this.values.ofCopy(copy, column)];
      // Where only the copy changed, the source could not take it yet, or the sync of the other end of a link brings it there. It stays until somebody changes one of the two.
      return there !== here && !(column.goesBack && !pair.gone && printIn(pair.prints, column) === printOf(there));
    });
  }
  /** Both sides changed since they were equal, and not to the same. */
  isConflict(pair: Pair, source: StoredRecord, copy: StoredRecord, column: Column): boolean {
    const print = printIn(pair.prints, column);
    return column.goesBack && !pair.gone && print !== printOf(this.values.ofSource(source, column)) && print !== printOf(this.values.ofCopy(copy, column));
  }
  /** The fingerprints as they are now: of each field that is equal on both sides, else the ones from before. */
  printsNow(before: Prints, source: StoredRecord, copy: StoredRecord): Prints {
    // A field that isn't there on one side right now can come back from the trash.
    const prints: Prints = Object.fromEntries(this.#sync.fields.map(({ slot }) => [slot, before[slot] ?? '']));
    for (const column of this.values.columns) {
      const there = this.values.ofSource(source, column);
      if (there === this.values.ofCopy(copy, column)) prints[column.field.slot] = printOf(there);
    }
    return prints;
  }
  /** Whether only the notes about this pair have to be brought up to date. */
  isStale(couple: Couple): boolean {
    const [source, copy, { pair }] = [this.sourceOf(couple), this.copyOf(couple), couple];
    if (!pair) return false;
    if (!source || !copy || !this.belongs(couple)) return !pair.gone && !copy;
    return pair.gone || Object.entries(this.printsNow(pair.prints, source, copy)).some(([slot, print]) => (pair.prints[Number(slot)] ?? '') !== print);
  }

  #goingBack(): Column[] { return this.values.columns.filter(({ field }) => field.goesBack); }
}
const printIn = (prints: Prints, { field }: Column): string => prints[field.slot] ?? '';
const withFields = (fields: readonly Column[]): Step | null => (fields.length > 0 ? { do: 'fields', fields } : null);
const isInTrash = ({ db }: Reading, id: RecordId): boolean => prepared(db, 'SELECT 1 FROM records WHERE id = ? AND deleted_at IS NOT NULL').get(id) !== undefined;
