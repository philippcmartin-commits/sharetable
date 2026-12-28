import { IMPORT_LIMITS, t, tCount } from '@sharetable/shared';
import type { CsvFile, Id, ImportFileChange, OfferedLink, ParcelFileView } from '@sharetable/shared';
import { ApiError, messageOf } from '../../api/ApiError.ts';
import { createStore } from '../../state/store.ts';
import type { DraftMemory } from './draftMemory.ts';
import type { DraftServer } from './draftServer.ts';
import { kindProblem } from './fileKind.ts';
import type { AllChanges } from './sheets.ts';

type ImportFile = CsvFile | ParcelFileView;
/** A file on its way. `reading`: the server has all of it and looks at it. */
export interface Upload {
  key: number; file: File; state: 'waiting' | 'sending' | 'reading' | 'failed'; /** From 0 to 1. */ share: number;
  message: string | null; canRetry: boolean; /** Nobody knows whether it arrived. */ isUnsure: boolean;
}
export interface DraftState {
  files: readonly ImportFile[]; links: readonly OfferedLink[]; uploads: readonly Upload[];
  /** What a person has set, by the number of the file. Another draft gives the same numbers to other files, so it goes away together with the files. */ changes: AllChanges;
  /** The server has forgotten the draft: it was started again, or a day has gone by. How many files were there, and how many of them can be sent once more. */ lost: { files: number; known: number } | null;
  /** Something that is no fault of one file. */ trouble: string | null;
  /** Files from before the page was loaded again couldn't be asked for. */ isWaiting: boolean;
}
const NOTHING: DraftState = { files: [], links: [], uploads: [], changes: {}, lost: null, trouble: null, isWaiting: false };
const isGone = (error: unknown): boolean => error instanceof ApiError && error.code === 'notFound' && error.path.includes('importId');

/** Read in the same way, so nothing has to be drawn again. */
const isSame = (one: ImportFile, other: ImportFile): boolean => one.file === other.file
  && (one.kind !== 'csv' || other.kind !== 'csv' || (one.encoding === other.encoding && one.separator === other.separator && one.hasHeader === other.hasHeader));

const notTaken = (over: number): string => tCount(over, 'One import takes {most} files. One was not taken.', 'One import takes {most} files. {count} were not taken.', { most: IMPORT_LIMITS.files });
/** Files that wait on the server until somebody starts. One is sent after the other, and each can be stopped. */
export class ImportDraft {
  readonly state = createStore<DraftState>(NOTHING);
  readonly #server: DraftServer;
  readonly #memory: DraftMemory;
  readonly #kind: 'csv' | 'zip';
  #id: Id<'import'> | null = null;
  /** What was sent from here, by the number it has now. */ readonly #sent = new Map<number, File>();
  /** The same of drafts that the server has forgotten. */ #lost: File[] = [];
  #sending: { key: number; controller: AbortController } | null = null;
  #isRunning = false;
  #last = 0;
  #reading = 0;
  constructor(parts: { server: DraftServer; memory: DraftMemory; kind: 'csv' | 'zip' }) { this.#server = parts.server; this.#memory = parts.memory; this.#kind = parts.kind; }

  get id(): Id<'import'> | null { return this.#id; }

  /** Goes on with what was there before the page was loaded again. */
  async resume(): Promise<void> {
    const id = this.#id ?? this.#memory.current();
    if (!id) return;
    this.#id = id;
    try {
      const { files, links } = await this.#server.read(id);
      if (this.#id === id) this.#set({ files, links, trouble: null, isWaiting: false });
    } catch (error) {
      if (!isGone(error)) { this.#set({ trouble: messageOf(error), isWaiting: true }); return; }
      this.#set({ trouble: null, isWaiting: false });
      // After the page was loaded again nothing of it is on the screen, and nobody misses it.
      if (this.state.get().files.length > 0) { this.lose(); return; }
      this.#id = null;
      this.#memory.forget(id);
    }
  }
  /** Nobody looks any more. The files that are there wait on the server. */
  leave(): void { this.#sending?.controller.abort(); this.#set({ uploads: [] }); }

  add(files: readonly File[]): void {
    const { files: there, uploads } = this.state.get();
    const room = Math.max(0, (this.#kind === 'zip' ? 1 : IMPORT_LIMITS.files) - there.length - uploads.length);
    const over = files.length - room;
    this.#set({ uploads: [...uploads, ...files.slice(0, room).map((file) => this.#upload(file))], trouble: over > 0 ? notTaken(over) : null });
    void this.#run();
  }
  /** Stops one that is on its way, or takes it off the list. */
  stop(key: number): void {
    if (this.#sending?.key === key) this.#sending.controller.abort();
    this.#drop(key);
  }
  edit(change: (before: AllChanges) => AllChanges): void { this.#set({ changes: change(this.state.get().changes) }); }
  retry(key: number): void { this.#put(key, { state: 'waiting', message: null, share: 0 }); void this.#run(); }

  /** Reads a file again in another way. */
  async change(file: number, change: ImportFileChange): Promise<void> {
    await this.#orLost(async (id) => {
      const next = await this.#server.change(id, file, change);
      this.#set({ files: this.state.get().files.map((one) => (one.file === file ? next : one)) });
    });
    await this.#findLinks();
  }
  async remove(file: number): Promise<void> {
    await this.#orLost(async (id) => {
      // Already gone is as good.
      await this.#server.remove(id, file).catch((error: unknown) => { if (!(error instanceof ApiError) || !error.path.includes('fileNumber')) throw error; });
      this.#sent.delete(file);
      this.#set({ files: this.state.get().files.filter((one) => one.file !== file) });
    });
    await this.#findLinks();
  }
  /** After the server lost everything: once more, as far as the files are still known here. */
  sendAgain(): void {
    const files = this.#lost;
    this.#lost = [];
    this.#set({ lost: null });
    this.add(files);
  }
  lose(): void {
    if (this.#id) this.#memory.forget(this.#id);
    this.#id = null;
    this.#lost.push(...this.#sent.values());
    this.#sent.clear();
    const { files, lost } = this.state.get();
    this.#set({ files: [], links: [], changes: {}, lost: { files: files.length + (lost?.files ?? 0), known: this.#lost.length } });
  }
  /** It has become a base, so the draft is gone. */
  started(): void { if (this.#id) this.#memory.forget(this.#id); this.#id = null; }

  #upload(file: File): Upload { return { key: this.#last += 1, file, state: 'waiting', share: 0, message: null, canRetry: true, isUnsure: false }; }
  #set(changes: Partial<DraftState>): void { this.state.set((before) => ({ ...before, ...changes })); }
  #put(key: number, changes: Partial<Upload>): void { this.#set({ uploads: this.state.get().uploads.map((one) => (one.key === key ? { ...one, ...changes } : one)) }); }
  #drop(key: number): void { this.#set({ uploads: this.state.get().uploads.filter((one) => one.key !== key) }); }

  async #run(): Promise<void> {
    if (this.#isRunning) return;
    this.#isRunning = true;
    let isNew = false;
    for (;;) {
      const next = this.state.get().uploads.find(({ state }) => state === 'waiting');
      if (!next) break;
      isNew = await this.#send(next) || isNew;
    }
    this.#isRunning = false;
    if (isNew) await this.#findLinks();
  }
  /** Whether there is a new file. */
  async #send({ key, file, isUnsure }: Upload): Promise<boolean> {
    const controller = new AbortController();
    const { signal } = controller;
    this.#sending = { key, controller };
    this.#put(key, { state: 'sending' });
    try {
      const problem = await kindProblem(file, this.#kind);
      if (problem) { this.#put(key, { state: 'failed', message: problem, canRetry: false }); return false; }
      const id = await this.#need();
      const arrived = isUnsure ? await this.#strange(id, file) : null;
      const added = arrived ?? await this.#server.add(id, file, { signal, onProgress: (share) => { if (!signal.aborted) this.#put(key, { share, state: share < 1 ? 'sending' : 'reading' }); } });
      if (signal.aborted) { await this.#server.remove(id, added.file); return false; }
      this.#sent.set(added.file, file);
      this.#set({ files: [...this.state.get().files, added], uploads: this.state.get().uploads.filter((one) => one.key !== key) });
      return true;
    } catch (error) {
      if (signal.aborted) { await this.#takeBack(file); return false; }
      if (isGone(error)) this.lose();
      this.#put(key, { state: 'failed', message: messageOf(error), isUnsure: error instanceof ApiError && error.code === 'offline' });
      return false;
    } finally { this.#sending = null; }
  }
  /** The draft, begun with the first file. If too many wait, the oldest of this person goes: they left it long ago, and can't get to it any more. */
  async #need(): Promise<Id<'import'>> {
    if (this.#id) return this.#id;
    const begin = async (): Promise<Id<'import'>> => (await this.#server.begin()).id;
    let id: Id<'import'>;
    try { id = await begin(); } catch (error) {
      const oldest = error instanceof ApiError && error.code === 'busy' ? this.#memory.oldest() : null;
      if (!oldest) throw error;
      await this.#server.cancel(oldest.id, oldest.workspaceId).catch(() => {});
      this.#memory.forget(oldest.id);
      id = await begin();
    }
    this.#id = id;
    this.#memory.begin(id);
    return id;
  }
  /** A file that the server has and this page doesn't know: its answer was lost. */
  async #strange(id: Id<'import'>, { size }: File): Promise<ImportFile | null> {
    const known = new Set(this.state.get().files.map(({ file }) => file));
    return (await this.#server.read(id)).files.find((one) => !known.has(one.file) && one.size === size) ?? null;
  }
  /** Stopped, but it can have arrived just before. */
  async #takeBack(file: File): Promise<void> {
    const id = this.#id;
    if (!id) return;
    try { const arrived = await this.#strange(id, file); if (arrived) await this.#server.remove(id, arrived.file); } catch { /* The next look at the draft shows it, and there it can be left out. */ }
  }
  async #orLost(work: (id: Id<'import'>) => Promise<void>): Promise<void> {
    if (!this.#id) return;
    try { await work(this.#id); } catch (error) { if (!isGone(error)) throw error; this.lose(); }
  }
  /** Offers change with every file. Of several answers the last one counts. */
  async #findLinks(): Promise<void> {
    const [id, turn] = [this.#id, this.#reading += 1];
    if (!id || this.#kind === 'zip') return;
    try {
      const { files, links } = await this.#server.read(id);
      if (turn !== this.#reading || this.#id !== id) return;
      const { files: known, isWaiting } = this.state.get();
      this.#set({ links, files: files.map((file) => known.find((one) => isSame(one, file)) ?? file), ...(isWaiting ? { isWaiting: false, trouble: null } : {}) });
    } catch (error) {
      if (turn !== this.#reading) return;
      if (isGone(error)) this.lose(); else this.#set({ links: [], trouble: t('Links between the files couldn’t be looked for. {why}', { why: messageOf(error) }), isWaiting: true });
    }
  }
}
