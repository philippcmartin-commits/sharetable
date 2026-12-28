import type { Id, StoredRecord } from '@sharetable/shared';
import type { Commit } from '../data/records/store.ts';

type RecordId = Id<'record'>;
type ByTable = ReadonlyMap<Id<'table'>, ReadonlySet<RecordId>>;

/** Several commits as one. */
export interface Changes {
  /** Records that were saved, or that show a new name of a linked one. */ touched: ByTable;
  /** The saved ones as they were before the first of these commits. null: not there. */ before: ReadonlyMap<RecordId, StoredRecord | null>;
  comments: ByTable;
  structure: boolean;
  /** Before and after can't be compared. */ rebuilt: boolean;
  /** Tables in which values were built or converted. */ converted: ReadonlySet<Id<'table'>>;
}

/** The commits of one base until every connection that watches it has been told. Each remembers its own place. */
export class Feed {
  readonly #commits: Commit[] = [];
  /** Place of the first commit in the list. */ #first = 0;
  #last: { from: number; to: number; changes: Changes } | null = null;
  /** Place after the newest commit. */
  get end(): number { return this.#first + this.#commits.length; }
  add(commit: Commit): void { this.#commits.push(commit); }

  /** null: nothing new. Most connections ask for the same, so the last answer is kept. */
  since(from: number): Changes | null {
    if (from >= this.end) return null;
    if (this.#last?.from !== from || this.#last.to !== this.end) this.#last = { from, to: this.end, changes: together(this.#commits.slice(from - this.#first)) };
    return this.#last.changes;
  }
  /** Nobody needs what is before this place any more. */
  forget(before: number): void {
    this.#commits.splice(0, before - this.#first);
    this.#first = Math.max(this.#first, before);
    this.#last = null;
  }
}

function together(commits: readonly Commit[]): Changes {
  const touched = new Map<Id<'table'>, Set<RecordId>>();
  const comments = new Map<Id<'table'>, Set<RecordId>>();
  const before = new Map<RecordId, StoredRecord | null>();
  const add = (map: Map<Id<'table'>, Set<RecordId>>, { tableId, recordId }: { tableId: Id<'table'>; recordId: RecordId }): void => {
    const known = map.get(tableId);
    if (known) known.add(recordId); else map.set(tableId, new Set([recordId]));
  };
  for (const { events, changes, withdrawn } of commits) {
    for (const event of events) add(event.kind === 'commentCreated' || event.kind === 'reactionAdded' ? comments : touched, event);
    for (const place of withdrawn) add(comments, place);
    // A restored record was in the trash before, where nobody saw it.
    for (const change of changes) if (!before.has(change.id)) before.set(change.id, change.kind === 'restored' ? null : change.before);
  }
  return { touched, before, comments, structure: commits.some((commit) => commit.schemaChanged), rebuilt: commits.some((commit) => commit.rebuilt),
    converted: new Set(commits.flatMap((commit) => commit.converted)) };
}
