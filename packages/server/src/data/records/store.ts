import type { AccessNews, Actor, Cause, Id, RecordEvent } from '@sharetable/shared';
import { inPassingTransaction, inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { Memory } from '../memory/memory.ts';
import { Stage } from '../memory/stage.ts';
import type { Linking, Reading, RecordChange, Recalculate } from '../memory/stage.ts';
import { tellAssigned } from '../notifications/assigned.ts';
import type { GatesNow } from '../notifications/tell.ts';
import { UNWATCHED } from '../opening.ts';
import type { Named, Opening } from '../opening.ts';
import { checkSynced } from '../syncs/limits.ts';
import { noteClock } from '../syncs/looks.ts';
import { eventsFor, saveEvents } from './events.ts';
import { markModified } from './modified.ts';
import { unknownTable } from './request.ts';
import { saveRecords } from './save.ts';
import { changeStructure } from './structure.ts';
import type { StructureWork } from './structure.ts';

interface StoreOptions {
  db: Database;
  /** Milliseconds since 1970. */ clock: () => number;
  recalculate: Recalculate;
  /** Tables nobody uses are dropped from memory above this number of records. */ maxRecordsInMemory: number;
  /** For whoever builds a base that is still arriving. */ arriving?: boolean;
  /** Told when a listener throws. The save is done by then. */ onListenerError: (error: unknown) => void;
  /** Watches every change of tables, fields and pages for what it opens to people outside. */ opening?: Opening;
  /** What others see right now, to tell only people who see the record. Asked once per transaction. Without it nobody is told anything. */ gatesNow?: GatesNow;
  /** Right before tables or fields of a base change, outside the transaction. */ beforeStructure?: (baseId: Id<'base'>) => void;
  /** Who owns a base right now. They are told of failed automations. */ ownersNow?: (baseId: Id<'base'>) => readonly Id<'user'>[];
  /** What this person was given and still has. For the inbox. */ accessNews?: (actor: Actor) => AccessNews[];
  /** Whether this person may show an interface to everybody right now. Without it nobody may. */ mayShareNow?: (userId: Id<'user'>, interfaceId: Id<'interface'>) => boolean;
  /** Who manages access to a base right now. They are told of a sync that rests. */ managersNow?: (baseId: Id<'base'>) => readonly Id<'user'>[];
}
export interface Commit {
  baseId: Id<'base'>; events: readonly RecordEvent[];
  /** The saved records before and after. A record is never changed in place, so they stay as they were. */ changes: readonly RecordChange[];
  /** Where a comment or reaction was taken away, or a comment was edited or resolved. Not an event, because no automation may start on it. */ withdrawn: readonly { tableId: Id<'table'>; recordId: Id<'record'> }[];
  /** People whose notifications changed. */ told: ReadonlySet<Id<'user'>>;
  /** Tables, fields, options or views are different now. */ schemaChanged: boolean;
  /** Cells can be different without an event or a change in the list, because fields were built or converted. */ rebuilt: boolean;
  /** Tables in which that happened. */ converted: readonly Id<'table'>[];
}
type CommitListener = (commit: Commit) => void;

/** The one way to change records. Every change goes through `transaction`. */
export class RecordStore {
  readonly memory: Memory;
  readonly #options: StoreOptions;
  readonly #listeners = new Set<CommitListener>();
  readonly #waiting: Commit[] = [];
  #telling = false;

  constructor(options: StoreOptions) {
    this.#options = options;
    this.memory = new Memory(options.db, options.maxRecordsInMemory, options.arriving);
  }

  /** For the data layer only. */ get db(): Database { return this.#options.db; }
  get nowMs(): number { return this.#options.clock(); }
  get opening(): Opening { return this.#options.opening ?? UNWATCHED; }
  get gatesNow(): GatesNow | undefined { return this.#options.gatesNow; }
  get ownersNow(): StoreOptions['ownersNow'] { return this.#options.ownersNow; }
  get accessNews(): StoreOptions['accessNews'] { return this.#options.accessNews; }
  mayShare(by: Id<'user'> | null, interfaceId: Id<'interface'>): boolean { return by !== null && this.#options.mayShareNow?.(by, interfaceId) === true; }
  get managersNow(): StoreOptions['managersNow'] { return this.#options.managersNow; }

  /** The base of this table for reading, outside a transaction. Its tables stay in memory until `release`. */
  look(tableId: Id<'table'>): { stage: Reading; release: () => void } {
    const baseId = this.memory.baseOf(tableId);
    const found = baseId && this.lookAtBase(baseId);
    if (!found) throw unknownTable();
    return found;
  }
  /** null: no such base, or it is in the trash. */
  lookAtBase(baseId: Id<'base'>): { stage: Linking; release: () => void } | null {
    const hold = this.memory.hold(baseId);
    return hold && { stage: new Stage(this.db, hold, this.nowMs), release: () => { hold.release(); } };
  }
  read<T>(tableId: Id<'table'>, work: (stage: Reading) => T): T {
    const { stage, release } = this.look(tableId);
    try { return work(stage); } finally { release(); }
  }

  /** Called after every COMMIT that wrote an event or an option or took away a comment, in the order of the commits. Returns the way to stop. */
  onCommit(listener: CommitListener): () => void {
    this.#listeners.add(listener);
    return () => { this.#listeners.delete(listener); };
  }

  /**
   * `work` makes the direct changes. Then come "last modified", recalculation, checks, records and events.
   * `finish` runs last, inside the same transaction: it can save something of its own, like the result of a step, and builds the answer.
   * If anything throws, database and memory are as before.
   */
  transaction<T, R>(baseId: Id<'base'>, cause: Cause, work: (stage: Stage) => T, finish: (value: T, stage: Stage) => R): R {
    const { db, clock, recalculate } = this.#options;
    const hold = this.memory.hold(baseId);
    if (!hold) throw unknownTable();
    let done = false;
    try {
      const stage = new Stage(db, hold, clock());
      let events: RecordEvent[] = [];
      let changes: RecordChange[] = [];
      const answer = (this.memory.isArriving ? inPassingTransaction : inTransaction)(db, () => {
        const value = work(stage);
        markModified(stage, cause.userId);
        recalculate(stage);
        stage.runChecks();
        changes = stage.changes().filter((change) => change.kind !== 'updated' || change.fieldIds.size > 0);
        checkSynced(stage, changes, cause);
        // Time alone is no edit: whoever has the record open must not get a conflict from it.
        if (cause.via !== 'clock') for (const { id, before } of changes) stage.setRevision(id, (before?.revision ?? 0) + 1);
        tellAssigned(stage, changes, cause, this.gatesNow);
        const written = eventsFor(stage, changes, cause);
        saveRecords(stage, changes);
        events = saveEvents(stage, written);
        if (cause.via === 'clock') noteClock(db, written, cause);
        return finish(value, stage);
      });
      done = true;
      this.memory.commit(stage.schema, stage.changes().map(({ tableId, id, kind, after }) => ({ tableId, id, record: kind === 'deleted' ? null : after })));
      const schemaChanged = stage.schema !== hold.schema;
      if (events.length > 0 || schemaChanged || stage.withdrawn.length > 0) this.#waiting.push({ baseId, events, changes, withdrawn: stage.withdrawn, told: stage.told, schemaChanged, rebuilt: false, converted: [] });
      return answer;
    } finally {
      hold.release(!done);
      if (done) this.#tell();
    }
  }

  /**
   * The one way to change tables and fields of a base, also moving them to the trash and back. `work` writes the rows; then everything
   * computed that this touches is worked out again. No events and no new revisions: nobody edited these records. `by`: whoever does it, or in whose name
   * a token or an automation does; null for a sync. It decides whether strangers with a link go on seeing pages that show something else afterwards. `named`: see `Opening`.
   */
  structure<T>(baseId: Id<'base'>, work: StructureWork<T>, by: Id<'user'> | null = null, named: Named | null = null): T {
    const { db, clock, beforeStructure, onListenerError } = this.#options;
    // Automations must not keep people from working on their tables.
    try { beforeStructure?.(baseId); } catch (error) { onListenerError(error); }
    const { value, touched, rewrites, changes } = changeStructure(db, this.memory, baseId, clock(), (inside, now) => this.opening.watch(baseId, named, () => work(inside, now)), (id) => this.mayShare(by, id));
    this.memory.schemaChanged(baseId, rewrites, changes.map(({ tableId, id, after }) => ({ tableId, id, record: after })));
    this.#waiting.push({ baseId, events: [], changes: [], withdrawn: [], told: new Set(), schemaChanged: true, rebuilt: true, converted: touched });
    this.#tell();
    return value;
  }

  /** Views are no part of the schema in memory, but open screens show them. */
  viewsChanged(baseId: Id<'base'>): void {
    this.#waiting.push({ baseId, events: [], changes: [], withdrawn: [], told: new Set(), schemaChanged: true, rebuilt: false, converted: [] });
    this.#tell();
  }

  /** A listener may save something itself. Its events then come after these for everyone. */
  #tell(): void {
    if (this.#telling) return;
    this.#telling = true;
    try {
      for (let commit = this.#waiting.shift(); commit; commit = this.#waiting.shift()) {
        for (const listener of [...this.#listeners]) {
          try { listener(commit); } catch (error) {
            try { this.#options.onListenerError(error); } catch { /* Reporting must not harm the save either. */ }
          }
        }
      }
    } finally { this.#telling = false; }
  }
}
