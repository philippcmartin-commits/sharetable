import { setImmediate } from 'node:timers/promises';
import { AppError, fieldsInFilter, newId, speech } from '@sharetable/shared';
import type { ExportProblem, ExportStarted, ExportWishes, Id } from '@sharetable/shared';
import { dayOf } from '../../time/zones.ts';
import { inTransaction } from '../../db/open.ts';
import { inLanguage } from '../../language/inLanguage.ts';
import { cleanFilename } from '../files/detect.ts';
import type { FileFolder, SavedFile } from '../files/folder.ts';
import type { StorageUse } from '../files/storage.ts';
import { doorQuery } from '../gate.ts';
import type { Gate } from '../gate.ts';
import type { Reading } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { Eyes, tablesBehind } from '../query/eyes.ts';
import { orderedIds } from '../query/order.ts';
import { planOf } from '../query/plan.ts';
import type { Plan } from '../query/plan.ts';
import { Turns } from '../query/turns.ts';
import type { RecordStore } from '../records/store.ts';
import { keepNewest } from './cleanUp.ts';
import { mayExport, rightsOn } from './rights.ts';
import { addRunning, setFailed, setReady } from './rows.ts';
import { ExportStopped, csvParts, sameFields } from './writer.ts';
import type { Content } from './writer.ts';

/** Of all people together. Each one has at most one. */
export const EXPORTS_AT_ONCE = 3;
interface ExportParts {
  store: RecordStore;
  /** A folder of its own, not the one for attachments. */ files: FileFolder;
  /** The same one as for uploads. */ use: StorageUse;
  /** From the settings, asked for each export. */ limits(): { storageBytes: number; hours: number };
  /** Told about errors nobody expected. The export has failed by then. */ onError(error: unknown): void;
}
interface ExportRequest extends ExportWishes { tableId: Id<'table'>; viewId: Id<'view'> | null }
/** For the audit log. */
export type ExportResult = { exportId: Id<'export'>; viewId: Id<'view'> | null } & ({ records: number } | { failed: true; reason: ExportProblem });
interface Job {
  id: Id<'export'>; userId: Id<'user'>; tableId: Id<'table'>; viewId: Id<'view'> | null; stage: Reading; gate: Gate; plan: Plan; content: Omit<Content, 'ids'>; filename: string;
  openGate: () => Gate; finished: (result: ExportResult) => void;
  /** What the storage has left now. */ free: () => number;
  bytes: number; records: number;
}

/** Exports being written. One for the whole server. */
export class Exports {
  readonly #parts: ExportParts;
  readonly #running = new Map<Id<'user'>, { job: Job; done: Promise<void> }>();
  #closed = false;
  constructor(parts: ExportParts) { this.#parts = parts; }

  /**
   * Checks everything that can be checked at once and writes the file afterwards. The rights are asked for again and again on the way,
   * which is why this takes a way to open a gate: a gate remembers its answers.
   * `finished` is called once the export is ready or has failed, inside the transaction that says so. If it throws for a ready one, the export has failed.
   */
  start(openGate: () => Gate, { tableId, viewId, ...wishes }: ExportRequest, finished: (result: ExportResult) => void): ExportStarted {
    const { store, limits } = this.#parts;
    // Held until the end, or the tables could be dropped from memory and read again for every part.
    const { stage, release } = store.look(tableId);
    try {
      const gate = openGate();
      const { userId } = mayExport(stage, gate, tableId);
      const plan = planOf(stage, gate, tableId, { ...(viewId ? { viewId } : {}) });
      // A button has no value.
      const columns = plan.columns.filter((field) => field.type !== 'button');
      if (columns.length === 0) throw new AppError('invalidRequest', 'There is no field to export', { path: viewId ? ['viewId'] : [] });
      if (this.#running.has(userId)) throw new AppError('alreadyRunning', 'Your last export is still being written');
      if (this.#closed || this.#running.size >= EXPORTS_AT_ONCE) throw new AppError('busy', 'Several exports are being written. Try again in a moment.', { retryAfter: 10 });
      const { storageBytes, hours } = limits();
      const free = this.#parts.use.free(store.db, storageBytes);
      if (free() <= 0) throw new AppError('tooLarge', 'The storage for files is full');

      const id = newId('export');
      const fieldIds = [...new Set([...columns, ...plan.sort.map(({ field }) => field)].map((field) => field.id).concat(plan.filters.flatMap((filter) => [...fieldsInFilter(filter)])))];
      const rights = rightsOn(stage, gate, tableId, fieldIds);
      const filename = filenameFor(stage, gate, plan, viewId);
      addRunning(store.db, { id, tableId, viewId, userId, filename, fieldIds, rights, door: doorQuery(gate.door) }, timeIn(store, 0), timeIn(store, hours));
      const job: Job = { id, userId, viewId, tableId, stage, gate, plan, filename, openGate, finished, free, bytes: 0, records: 0, content: { tableId, columns, wishes, fieldIds, rights } };
      this.#running.set(userId, { job, done: inLanguage(wishes.asShown ? speech().language : 'en', () => this.#run(job)).finally(() => { this.#running.delete(userId); release(); }) });
      return { id, status: 'running' };
    } catch (error) { release(); throw error; }
  }
  /** Before the server stops: ends what is being written, marks it as failed and waits for that. No new ones after this. */
  async close(): Promise<void> {
    this.#closed = true;
    await this.settled();
  }
  /** Waits for everything that is being written now. */
  async settled(): Promise<void> { await Promise.all([...this.#running.values()].map(({ done }) => done)); }

  /** Never throws. */
  async #run(job: Job): Promise<void> {
    const { store, files } = this.#parts;
    const about = { exportId: job.id, viewId: job.viewId };
    let saved: SavedFile | null = null;
    try {
      // The answer to the request goes out first.
      await setImmediate();
      await keepNewest(this.#parts, job.userId);
      await this.#load(job);
      const ids = await orderedIds(new Eyes(job.stage, job.gate), job.plan, new Turns({ who: job.userId }));
      saved = await files.save(csvParts(store, job.openGate, { ...job.content, ids }, (part) => { this.#count(job, part); }), job.filename, Infinity);
      this.#ready(job, saved, () => { job.finished({ ...about, records: job.records }); });
    } catch (error) {
      // If Windows holds the file right now, the hourly job removes it.
      if (saved) await files.remove(saved.storageName).catch(() => undefined);
      this.#parts.use.end(job.bytes, 0);
      const reason = problemOf(error);
      if (reason === 'serverError') this.#report(error);
      try {
        inTransaction(store.db, () => {
          setFailed(store.db, job.id, reason);
          job.finished({ ...about, failed: true, reason });
        });
      } catch (second) { this.#report(second); }
    }
  }
  /** Reads the linked tables into memory, one after the other. */
  async #load({ stage, content }: Job): Promise<void> {
    const tables = new Set<Id<'table'>>();
    for (const field of content.columns) tablesBehind(stage.schema, field, tables);
    for (const id of tables) {
      stage.records(id).next();
      await setImmediate();
    }
  }
  #count(job: Job, { bytes, records }: { bytes: number; records: number }): void {
    if (this.#closed) throw new ExportStopped('stopped');
    this.#parts.use.begin(bytes);
    job.bytes += bytes;
    job.records += records;
    if (job.free() < 0) throw new ExportStopped('tooLarge');
  }
  /** No `await` in here, so nothing can change between the last look at the rights and the end. */
  #ready(job: Job, saved: SavedFile, finished: () => void): void {
    const { store, limits } = this.#parts;
    if (this.#closed) throw new ExportStopped('stopped');
    store.read(job.tableId, (stage) => sameFields(stage, job.openGate(), job.content));
    inTransaction(store.db, () => {
      const isThere = setReady(store.db, job.id, { storageName: saved.storageName, size: saved.size, records: job.records, expiresAt: timeIn(store, limits().hours) });
      if (!isThere) throw new ExportStopped('changed');
      finished();
    });
    this.#parts.use.end(job.bytes, saved.size);
    job.bytes = 0;
  }
  #report(error: unknown): void { try { this.#parts.onError(error); } catch { /* Reporting must not stop the server. */ } }
}

const timeIn = (store: RecordStore, hours: number): string => new Date(store.nowMs + hours * 3_600_000).toISOString();

/** After the start only rights can be refused, or a table be gone. */
function problemOf(error: unknown): ExportProblem {
  if (error instanceof ExportStopped) return error.problem;
  return error instanceof AppError && (error.code === 'notFound' || error.code === 'notAllowed') ? 'changed' : 'serverError';
}

/** Name of the view, page or table and the day. Through a page the table stays unnamed. Without signs that Windows doesn't take. */
function filenameFor(stage: Reading, { door }: Gate, { table }: Plan, viewId: Id<'view'> | null): string {
  const nameOf = (sql: string, id: string): string => String(prepared(stage.db, sql).get(id)?.['name']);
  const own = door.via === 'page' ? nameOf('SELECT name FROM pages WHERE id = ?', door.pageId) : table.name;
  const name = viewId ? nameOf('SELECT name FROM views WHERE id = ?', viewId) : own;
  const short = [...name.replace(/[\\/:*?"<>|]/g, '-')].slice(0, 100).join('');
  return cleanFilename(`${short} ${dayOf(stage.nowMs, stage.schema.timeZone)}.csv`);
}
