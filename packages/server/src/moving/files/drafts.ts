import { AppError, IMPORT_LIMITS, newId, phrase, spoken, toldLeft } from '@sharetable/shared';
import type { CsvFile, Id, ImportFileChange, ImportView, OfferedLink, ParcelFileView } from '@sharetable/shared';
import type { SentFile } from '../../data/attachments/upload.ts';
import { offeredLinks } from '../csv/links.ts';
import { lookAtCsv } from '../csv/look.ts';
import type { CsvSource } from '../csv/plan.ts';
import type { ZippedParcel } from '../zip/parcel.ts';
import type { Room, WorkPlace } from './place.ts';
import { lookAtParcel } from './parcelView.ts';
import { asRequest, keepFile, needCsv } from './received.ts';

/** Of one person at the same time, and of all. Each can take a good part of the memory and the storage. */
const [MOST_OWN, MOST_ALL] = [5, 30];
const KEPT_MS = 24 * 3_600_000;

interface Held { number: number; filename: string; path: string; size: number }
type HeldFile = Held & ({ kind: 'csv'; chosen: ImportFileChange; look: CsvSource['look'] } | { kind: 'parcel'; parcel: ZippedParcel; view: Omit<ParcelFileView, 'file' | 'filename' | 'size'> });
export interface Draft {
  id: Id<'import'>; owner: Id<'user'>; workspaceId: Id<'workspace'>; room: Room; files: HeldFile[]; untilMs: number;
  /** The last number of a file. One that was removed is never given again. */ last: number; links: OfferedLink[] | null; /** The work on it so far. The next one waits for it. */ turn: Promise<unknown>;
}
interface DraftParts { place: WorkPlace; clock(): number; /** For one CSV file, as for any other upload. */ fileBytes(): number }
/** Whose, and which. */
export interface DraftKey { owner: Id<'user'>; workspaceId: Id<'workspace'>; id: Id<'import'> }

/** Files that somebody has brought to make a base of. They wait here until the person has looked at them and starts, for a day at most. */
export class Drafts {
  readonly #parts: DraftParts;
  readonly #drafts = new Map<Id<'import'>, Draft>();
  #beginning = 0;
  constructor(parts: DraftParts) { this.#parts = parts; }

  async begin(owner: Id<'user'>, workspaceId: Id<'workspace'>): Promise<ImportView> {
    await this.removeOld();
    const own = [...this.#drafts.values()].filter((draft) => draft.owner === owner);
    if (own.length >= MOST_OWN || this.#drafts.size + this.#beginning >= MOST_ALL) throw new AppError('busy', 'Too many imports are waiting to be started. Finish or cancel one', { retryAfter: 60 });
    this.#beginning += 1;
    try {
      const draft: Draft = { id: newId('import'), owner, workspaceId, room: await this.#parts.place.room(), files: [], untilMs: 0, last: 0, links: null, turn: Promise.resolve() };
      this.#drafts.set(draft.id, draft);
      return this.#view(draft);
    } finally { this.#beginning -= 1; }
  }
  read(key: DraftKey): Promise<ImportView> { return this.inTurn(key, async (draft) => this.#view(draft)); }

  /** A ZIP file is a parcel and everything else a CSV file, whatever it is called. */
  add(key: DraftKey, sent: () => Promise<SentFile>): Promise<CsvFile | ParcelFileView> {
    return this.inTurn(key, async (draft) => {
      if (draft.files.length >= IMPORT_LIMITS.files) throw new AppError('tooLarge', phrase('At most {most} files', { most: IMPORT_LIMITS.files }));
      if (draft.files.some(({ kind }) => kind === 'parcel')) throw new AppError('conflict', 'A parcel is an import of its own');
      const kept = await asRequest(async () => keepFile(draft.room, await sent(), this.#parts.fileBytes()));
      const { isZip, filename, path, size } = kept;
      try {
        if (isZip && draft.files.length > 0) throw new AppError('conflict', 'A parcel is an import of its own');
        if (!isZip) await needCsv(path, filename);
        const about: Held = { number: draft.last += 1, filename, path, size };
        const file: HeldFile = isZip ? { ...about, kind: 'parcel', ...await asRequest(() => lookAtParcel(path)) } : { ...about, kind: 'csv', chosen: {}, look: await lookAtCsv(path, filename, {}) };
        this.#needRows(draft, file);
        draft.files.push(file);
        draft.links = null;
        return viewOf(file);
      } catch (error) { await draft.room.drop(path, size); throw error; }
    });
  }
  change(key: DraftKey, number: number, change: ImportFileChange): Promise<CsvFile | ParcelFileView> {
    return this.inTurn(key, async (draft) => {
      const file = fileIn(draft, number);
      if (file.kind !== 'csv') throw new AppError('invalidRequest', 'Only a CSV file can be read in another way');
      const chosen = { ...file.chosen, ...change };
      const changed = { ...file, chosen, look: await lookAtCsv(file.path, file.filename, chosen) };
      this.#needRows(draft, changed);
      draft.files[draft.files.indexOf(file)] = changed;
      draft.links = null;
      return viewOf(changed);
    });
  }
  remove(key: DraftKey, number: number): Promise<void> {
    return this.inTurn(key, async (draft) => {
      const file = fileIn(draft, number);
      draft.files.splice(draft.files.indexOf(file), 1);
      draft.links = null;
      await draft.room.drop(file.path, file.size);
    });
  }
  cancel(key: DraftKey): Promise<void> { return this.inTurn(key, async (draft) => { this.letGo(draft); await draft.room.leave(); }); }
  /** Its room now belongs to somebody else. */
  letGo({ id }: Draft): void { this.#drafts.delete(id); }

  /** One thing after the other for each import. Somebody else's is as unknown as one that never was. */
  async inTurn<T>({ owner, workspaceId, id }: DraftKey, work: (draft: Draft) => Promise<T>): Promise<T> {
    const find = (): Draft => {
      const draft = this.#drafts.get(id);
      if (!draft || draft.owner !== owner || draft.workspaceId !== workspaceId) throw new AppError('notFound', 'This import does not exist, or it has waited too long', { path: ['importId'] });
      return draft;
    };
    const draft = find();
    // Again when it is its turn: the one before can have been the start.
    const mine = draft.turn.then(() => { draft.untilMs = this.#parts.clock() + KEPT_MS; return work(find()); });
    draft.untilMs = this.#parts.clock() + KEPT_MS;
    draft.turn = mine.catch(() => undefined);
    return mine;
  }
  async removeOld(): Promise<void> {
    for (const draft of this.#drafts.values()) if (draft.untilMs !== 0 && draft.untilMs <= this.#parts.clock()) { this.letGo(draft); await draft.turn; await draft.room.leave(); }
  }

  #view(draft: Draft): ImportView {
    draft.untilMs = this.#parts.clock() + KEPT_MS;
    draft.links ??= offeredLinks(draft.files.flatMap((file) => (file.kind === 'csv' ? [{ file: file.number, look: file.look }] : [])));
    return { id: draft.id, files: draft.files.map(viewOf), links: draft.links, expiresAt: new Date(draft.untilMs).toISOString() };
  }
  #needRows(draft: Draft, added: HeldFile): void {
    const rows = [...draft.files.filter(({ number }) => number !== added.number), added].reduce((sum, file) => sum + (file.kind === 'csv' ? file.look.rows : 0), 0);
    if (rows > IMPORT_LIMITS.rows) throw new AppError('tooLarge', phrase('At most {most} rows in all files together', { most: IMPORT_LIMITS.rows }));
  }
}

function fileIn({ files }: Draft, number: number): HeldFile {
  const file = files.find((one) => one.number === number);
  if (!file) throw new AppError('notFound', 'This import has no such file', { path: ['fileNumber'] });
  return file;
}
function viewOf(file: HeldFile): CsvFile | ParcelFileView {
  const { number, filename, size } = file;
  if (file.kind === 'parcel') return { ...file.view, left: file.view.left.map(toldLeft), file: number, filename, size };
  const { table, encoding, separator, hasHeader, rows, columns, preview, notes } = file.look;
  return { kind: 'csv', file: number, filename, size, table, encoding, separator, hasHeader, rows, columns, preview, notes: notes.map((note) => spoken(note)) };
}
