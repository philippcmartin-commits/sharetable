import { AppError, newId, phrase, toldLeft } from '@sharetable/shared';
import type { ArrivalReport, Id, LeftOut, MoveProblem, MoveState, Parcel, SavedField, SnapshotReason, SnapshotSummary } from '@sharetable/shared';
import { dayOf } from '../../time/zones.ts';
import { inTransaction } from '../../db/open.ts';
import type { FileFolder } from '../files/folder.ts';
import type { StorageUse } from '../files/storage.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';
import { missing } from '../structure/request.ts';
import { arrivingFields, duplicateField, removeArrivingField } from './duplicate/field.ts';
import type { FieldRequest } from './duplicate/field.ts';
import { duplicateTable, settleResults, unsettledTables } from './duplicate/table.ts';
import type { TableRequest } from './duplicate/table.ts';
import { Moves } from './moves.ts';
import type { MoveWork } from './moves.ts';
import { packBase } from './pack/pack.ts';
import type { Packed } from './pack/pack.ts';
import { folderSource } from './parcel/folder.ts';
import type { Renewal } from './parcel/renew.ts';
import type { ParcelSource, ParcelTarget } from './parcel/source.ts';
import { MoveEnded, Progress } from './progress.ts';
import { endAllMoves } from './rows.ts';
import type { SnapshotFolder } from './snapshots/folder.ts';
import { sealRights, sealedRightsIn, sealedSource, sealedTarget } from './snapshots/parcel.ts';
import { addSnapshot, isSnapshot, removeRow, snapshotIn, snapshotsOf } from './snapshots/rows.ts';
import { rightsInside } from './snapshots/sealedRights.ts';
import type { SealedRights } from './snapshots/sealedRights.ts';
import { lastEvent, structureOf } from './snapshots/state.ts';
import { lookAtStructure } from './unpack/look.ts';
import type { PeopleChoice } from './unpack/people.ts';
import { arrivingBases, removeArriving } from './unpack/remove.ts';
import { unpackParcel } from './unpack/unpack.ts';

interface MovingParts {
  store: RecordStore; /** For attachments. */ files: FileFolder; snapshots: SnapshotFolder; /** The same one as for uploads. */ use: StorageUse;
  storageBytes(): number; onError(error: unknown): void;
  /** Rules and roles for a restored base, inside the transaction that opens it. */ limitRestored(restored: { from: Id<'base'>; to: Id<'base'>; starter: Id<'user'>; sealed: SealedRights; now: string; renewal: Renewal }): void;
  /** A new base, or a new table in one, is there for everybody. */ opened(baseId: Id<'base'>): void;
  /** Around whatever removes a file. While a backup is made nothing goes, because the copy has to have it: then the next start removes it. */ removing?(work: () => Promise<void>): Promise<void>;
}
interface Snapshotting { baseId: Id<'base'>; name: string; reason: SnapshotReason; userId: Id<'user'> | null; /** Asked again at the end. Throws if it isn't allowed any more. */ need?: () => void; fromTrash?: readonly Id<'table'>[] }
/** A base that becomes another one next to it. `need` is asked at once and again at the end. */
interface BaseCopy { baseId: Id<'base'>; userId: Id<'user'>; name: string; need(): void }
interface Unpacking {
  /** A folder with a parcel, or the work that writes one. Its steps count as the first phase, and it has to ask `progress.check()` now and then. */
  from: string | ((progress: Progress) => Promise<string>);
  workspaceId: Id<'workspace'>; /** Becomes Owner. */ userId: Id<'user'>;
  /** Of the new base. null: as in the parcel. */ name: string | null; people: PeopleChoice;
  /** Whether the person may still make a base there. Asked now and again at the end. Throws if not. */ need(): void;
  /** However it ends, for example to remove the folder. */ over?(): Promise<void>;
}

interface Packing {
  baseId: Id<'base'>; userId: Id<'user'>; /** Asked at once and again at the end. Throws if it isn't allowed (any more). */ need(): void;
  write(name: string, pack: (target: ParcelTarget) => Promise<unknown>): Promise<void>;
  /** Whatever `write` made has to go, also if it was complete. */ failed(): Promise<void>;
}

/** What stands there for an AI today counts for the copy too. The snapshot doesn't have it, and the report could not say so to an AI. */
function keepInstructions(db: RecordStore['db'], from: Id<'base'>, to: Id<'base'>): void {
  prepared(db, 'INSERT INTO base_ai_instructions (base_id, text) SELECT ?, text FROM base_ai_instructions WHERE base_id = ?').run(to, from);
}

/** Packing, unpacking and snapshots. One for the whole server. */
export class Moving {
  readonly #parts: MovingParts;
  readonly #moves: Moves;
  readonly #cleaning = new Set<Promise<unknown>>();
  /** Copies of fields under way, by table, and results of copied tables that are worked out again. */ readonly #under = new Map<string, Progress>();
  #closed = false;
  constructor(parts: MovingParts) { this.#parts = parts; this.#moves = new Moves(parts.store, parts.onError); }

  read(userId: Id<'user'> | null, id: Id<'move'>): MoveState { return this.#moves.read(userId, id); }
  list(userId: Id<'user'> | null, workspaceId: Id<'workspace'>): MoveState[] { return this.#moves.list(userId, workspaceId); }
  stop(userId: Id<'user'> | null, id: Id<'move'>): MoveState { return this.#moves.stop(userId, id); }
  /** Both also wait until everything is cleaned up. */
  async close(): Promise<void> {
    this.#closed = true;
    for (const progress of this.#under.values()) progress.stop();
    await this.#moves.close();
    await this.settled();
  }
  async settled(): Promise<void> { await this.#moves.settled(); while (this.#cleaning.size > 0) await Promise.all(this.#cleaning); }

  /** For a dry run: what would be said about the tables and fields of this parcel. */
  look(parcel: Parcel): Promise<{ left: LeftOut[]; more: number }> { return lookAtStructure(this.#parts.store.db, parcel); }
  /** Makes a new base of a parcel, whoever wrote it. The entry for every import. */
  unpack({ from, workspaceId, userId, name, people, need, over }: Unpacking): { id: Id<'move'>; done: Promise<MoveProblem | 'stopped' | null> } {
    need();
    const started = this.#moves.start({ kind: 'import', workspaceId, userId, name: name ?? 'Import', baseId: null }, async ({ progress, ready }) => { // no text
      progress.begin('reading');
      const folder = typeof from === 'string' ? from : await from(progress);
      await this.#arrive(folderSource(folder), { workspaceId, userId, name, people }, progress, (baseId, called) => { need(); ready({ baseId, name: called }); });
    });
    return over ? { id: started.id, done: this.#afterwards(started.done, over) } : started;
  }
  #afterwards<T>(done: Promise<T>, over: () => Promise<void>): Promise<T> {
    const cleaned = done.then(async (why) => { try { await over(); } catch (error) { this.#parts.onError(error); } return why; }).finally(() => { this.#cleaning.delete(cleaned); });
    this.#cleaning.add(cleaned);
    return cleaned;
  }

  /** Writes a base into a parcel wherever the caller wants it. `write` gets the name of the base and the packing itself, and it has to be complete when it returns. */
  pack({ baseId, userId, need, write, failed }: Packing): { id: Id<'move'>; done: Promise<MoveProblem | 'stopped' | null> } {
    const { store } = this.#parts;
    const { db } = store;
    need();
    const place = prepared(db, 'SELECT workspace_id, name FROM bases WHERE id = ? AND deleted_at IS NULL').get(baseId);
    if (!place) throw missing();
    const name = String(place['name']);
    const { id, done } = this.#moves.start({ kind: 'export', workspaceId: place['workspace_id'] as Id<'workspace'>, userId, name, baseId }, async ({ progress, ready }) => {
      await write(name, (target) => packBase({ db, baseId, target, progress, nowMs: store.nowMs }));
      inTransaction(db, () => { need(); ready({ baseId, name }); });
    });
    let why: MoveProblem | 'stopped' | null = null;
    return { id, done: this.#afterwards(done.then((ended) => (why = ended)), async () => { if (why !== null) await failed(); }) };
  }

  /** Answers at once with the ID of the move, like the others. */
  duplicateTable(request: TableRequest): { id: Id<'move'>; done: Promise<MoveProblem | 'stopped' | null> } {
    const { store, opened } = this.#parts;
    const { baseId, userId, name } = request;
    request.need();
    const place = prepared(store.db, 'SELECT workspace_id FROM bases WHERE id = ? AND deleted_at IS NULL').get(baseId);
    if (!place) throw missing();
    return this.#moves.start({ kind: 'table', workspaceId: place['workspace_id'] as Id<'workspace'>, userId, name, baseId }, async ({ progress, ready }) => {
      const tableId = await duplicateTable({ ...this.#parts, db: store.db }, request, progress, ready);
      opened(baseId);
      // Not waited for: the copy is there.
      void this.#alongside(tableId, (own) => settleResults(store, { baseId, tableId }, () => { own.check(); })).catch((error: unknown) => {
        // What is left to do is written down for the next start.
        if (!(error instanceof MoveEnded)) this.#parts.onError(error);
      });
    });
  }
  /** Answers once the copy is there. */
  async duplicateField(request: FieldRequest): Promise<SavedField> {
    request.need();
    const busy = (text: string): AppError => new AppError('busy', text, { retryAfter: 10 });
    if (this.#closed) throw busy(phrase('The server is about to stop. Try again in a moment.'));
    if (this.#under.has(request.tableId)) throw busy(phrase('This table is still busy with another copy. Try again in a moment.'));
    try {
      const saved = await this.#alongside(request.tableId, (progress) => duplicateField({ ...this.#parts, db: this.#parts.store.db }, request, progress));
      this.#parts.opened(request.baseId);
      return saved;
    } catch (error) {
      if (!(error instanceof MoveEnded)) throw error;
      throw error.why === 'noSpace' ? new AppError('tooLarge', 'There is not enough space for another copy of these files') : busy(phrase('The server is about to stop. Try again in a moment.'));
    }
  }
  /** Something that nobody follows, but that ends when the server stops. */
  #alongside<T>(key: string, work: (progress: Progress) => Promise<T>): Promise<T> {
    const progress = new Progress();
    if (this.#closed) progress.stop();
    this.#under.set(key, progress);
    const done = work(progress).finally(() => { this.#under.delete(key); this.#cleaning.delete(settled); });
    const settled = done.then(() => undefined, () => undefined);
    this.#cleaning.add(settled);
    return done;
  }

  snapshots(baseId: Id<'base'>): SnapshotSummary[] { return snapshotsOf(this.#parts.store.db, baseId); }
  snapshot({ baseId, name, reason, userId, need, fromTrash = [] }: Snapshotting): { id: Id<'move'>; done: Promise<MoveProblem | 'stopped' | null> } {
    const { store, files, snapshots } = this.#parts;
    const { db } = store;
    const place = prepared(db, 'SELECT workspace_id FROM bases WHERE id = ? AND deleted_at IS NULL').get(baseId);
    if (!place) throw missing();
    return this.#moves.start({ kind: 'snapshot', workspaceId: place['workspace_id'] as Id<'workspace'>, userId, name, baseId }, async ({ progress, ready }) => {
      const id = newId('snapshot');
      const { size, about, packed: { parcel, records, files: named } } = await this.#seal(id, { baseId, fromTrash, withRecords: true }, progress);
      try {
        for (const path of named.keys()) if (!await files.has(path)) throw new Error('A file is gone that the snapshot needs');
        inTransaction(db, () => {
          need?.();
          if (!prepared(db, 'SELECT 1 FROM bases WHERE id = ? AND deleted_at IS NULL').get(baseId)) throw new MoveEnded('changed');
          addSnapshot(db, { id, baseId, name, reason, takenBy: userId, size, tables: parcel.tables.length, records, ...about }, named.keys());
          ready({ baseId, snapshotId: id, name });
        });
      } catch (error) { await snapshots.remove(id); throw error; }
    });
  }
  /** The base as it is now in a sealed file with this ID, and what a snapshot has to know about it. */
  async #seal(id: Id<'snapshot'>, { baseId, fromTrash = [], withRecords }: { baseId: Id<'base'>; fromTrash?: readonly Id<'table'>[]; withRecords: boolean }, progress: Progress) {
    const { store, snapshots, use, storageBytes } = this.#parts;
    const { db } = store;
    const last = Number(prepared(db, 'SELECT size FROM snapshots WHERE base_id = ? ORDER BY taken_at DESC LIMIT 1').get(baseId)?.['size'] ?? 0);
    await snapshots.needDisk(last * 2);
    const about = { eventsSeq: 0, structure: '', takenAt: '' };
    const packed: { of: Packed | null } = { of: null };
    const size = await snapshots.write(id, { use, db, bytes: storageBytes() }, async (writer) => {
      packed.of = await packBase({ db, baseId, target: sealedTarget(writer), progress, nowMs: store.nowMs, fromTrash, withRecords, alongside: async (still) => {
        Object.assign(about, { eventsSeq: lastEvent(still.db), structure: structureOf(still.db, baseId), takenAt: new Date(store.nowMs).toISOString() });
        await sealRights(writer, rightsInside(still.db, baseId, [...still.schema.tables.keys()]));
      } });
    });
    return { size, about, packed: packed.of! };
  }
  /** A new base next to the old one, from a sealed file. */
  async #open(id: Id<'snapshot'>, { baseId, workspaceId, userId, name, need }: BaseCopy & { workspaceId: Id<'workspace'> }, { progress, ready }: Parameters<MoveWork>[0]): Promise<void> {
    const { store, snapshots, files, limitRestored } = this.#parts;
    const { db } = store;
    progress.begin('reading');
    const reader = await snapshots.open(id);
    try {
      const sealed = await sealedRightsIn(reader);
      await this.#arrive(sealedSource(reader, files), { workspaceId, userId, name, people: { match: 'same' } }, progress, (to, made, renewal) => {
        need();
        keepInstructions(db, baseId, to);
        limitRestored({ from: baseId, to, starter: userId, sealed, now: new Date(store.nowMs).toISOString(), renewal });
        ready({ baseId: to, name: made });
      });
    } finally { await reader.close(); }
  }
  /** A new base next to this one, as it is now. The file in between is nobody's snapshot: it goes at the end, and after a crash with the next start. */
  duplicate({ withRecords, ...copy }: BaseCopy & { withRecords: boolean }): { id: Id<'move'>; done: Promise<MoveProblem | 'stopped' | null> } {
    const { baseId, userId, name, need } = copy;
    need();
    const place = prepared(this.#parts.store.db, 'SELECT workspace_id FROM bases WHERE id = ? AND deleted_at IS NULL').get(baseId);
    if (!place) throw missing();
    const workspaceId = place['workspace_id'] as Id<'workspace'>;
    const file = newId('snapshot');
    const { id, done } = this.#moves.start({ kind: 'restore', workspaceId, userId, name, baseId: null }, async (work) => {
      await this.#seal(file, { baseId, withRecords }, work.progress);
      await this.#open(file, { ...copy, workspaceId }, work);
    });
    return { id, done: this.#afterwards(done, () => this.#parts.snapshots.remove(file)) };
  }
  /** `need`: sight of the whole old base, and the right to make a new one. */
  restore({ snapshotId, name, ...copy }: Omit<BaseCopy, 'name'> & { snapshotId: Id<'snapshot'>; name: string | undefined }): { id: Id<'move'>; done: Promise<MoveProblem | 'stopped' | null> } {
    const { db } = this.#parts.store;
    const { baseId, userId, need } = copy;
    need();
    const found = snapshotIn(db, baseId, snapshotId);
    const base = prepared(db, 'SELECT workspace_id, name, time_zone FROM bases WHERE id = ?').get(baseId);
    if (!found || !base) throw missing();
    const workspaceId = base['workspace_id'] as Id<'workspace'>;
    const called = name ?? `${[...String(base['name'])].slice(0, 100).join('')} (${dayOf(Date.parse(found.takenAt), String(base['time_zone']))})`;
    return this.#moves.start({ kind: 'restore', workspaceId, userId, name: called, baseId: null }, (work) => this.#open(snapshotId, { ...copy, name: called, workspaceId }, work));
  }
  /** First the row: a row without a file would offer something that isn't there. */
  async removeSnapshot(baseId: Id<'base'>, id: Id<'snapshot'>): Promise<{ name: string }> {
    const found = snapshotIn(this.#parts.store.db, baseId, id);
    if (!found) throw missing();
    await this.dropSnapshot(id);
    return { name: found.name };
  }
  async dropSnapshot(id: Id<'snapshot'>): Promise<void> {
    removeRow(this.#parts.store.db, id);
    // If Windows holds the file right now, the next start removes it.
    const { snapshots, onError, removing = (work: () => Promise<void>) => work() } = this.#parts;
    await removing(() => snapshots.remove(id)).catch(onError);
  }
  /** null: this base didn't come out of a parcel. */
  report(baseId: Id<'base'>): ArrivalReport {
    const text = prepared(this.#parts.store.db, 'SELECT report FROM arrival_reports WHERE base_id = ?').get(baseId)?.['report'];
    if (typeof text !== 'string') throw new AppError('notFound', 'This base was not moved in or restored');
    const { left, ...rest } = JSON.parse(text) as ArrivalReport;
    return { ...rest, left: left.map(toldLeft) };
  }

  async #arrive(
    source: ParcelSource, { workspaceId, userId, name, people }: Pick<Unpacking, 'workspaceId' | 'userId' | 'name' | 'people'>, progress: Progress,
    opening: (baseId: Id<'base'>, name: string, renewal: Renewal) => void,
  ): Promise<void> {
    const { store, files, use, snapshots, storageBytes, opened } = this.#parts;
    await snapshots.needDisk(0);
    const { baseId } = await unpackParcel({ db: store.db, files, use, clock: () => store.nowMs }, { source, workspaceId, userId, name, people, storageBytes: storageBytes(), opening }, progress);
    store.memory.schemaChanged(baseId);
    opened(baseId);
  }

  /** Before the server takes requests. What a crash cut off is removed: rows and files of bases that didn't arrive, and files that no snapshot has. */
  async recover(): Promise<void> {
    const { store: { db, nowMs }, files, snapshots } = this.#parts;
    const began = endAllMoves(db, new Date(nowMs).toISOString());
    for (const baseId of arrivingBases(db)) await removeArriving(db, files, baseId);
    for (const fieldId of arrivingFields(db)) await removeArrivingField(db, files, fieldId);
    for (const one of unsettledTables(db)) await settleResults(this.#parts.store, one, () => undefined);
    // Files are copied before a row names them. Only those that are newer than the work can be from it.
    if (began !== null) {
      const known = (name: string): boolean => prepared(db, 'SELECT 1 FROM attachments WHERE storage_name = ?1 UNION ALL SELECT 1 FROM snapshot_files WHERE storage_name = ?1').get(name) !== undefined;
      for await (const name of files.names()) if (!known(name)) await files.removeNew(name, Date.parse(began));
    }
    await snapshots.removeStrays((id) => isSnapshot(db, id));
  }
}
