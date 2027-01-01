import { AppError, phrase } from '@toastable/shared';
import type { BackupFolder, BackupsAnswer, BackupsInput, FolderList, Id } from '@toastable/shared';
import { recorded } from '../accounts/audit.ts';
import { callerId } from '../accounts/context.ts';
import type { Accounts, Caller } from '../accounts/context.ts';
import { decrypt, encrypt } from '../accounts/encryption.ts';
import { checkNewPassword } from '../accounts/passwordRules.ts';
import { maySettings, requirePermission } from '../accounts/permissions.ts';
import { endPause, heldAutomations, installationName, restorePause } from '../data/backups/installation.ts';
import { backupFolders, backupSets, backupSettings, forgetSets, saveFolderResult, sealedWithKey, setBackupFolders, setBackupSettings, setCurrentSet } from '../data/backups/settings.ts';
import type { StoredFolder, StoredSet } from '../data/backups/settings.ts';
import { afterSnapshot } from '../data/backups/snapshot.ts';
import { dropWarnings, setWarnings, warnedOf, warnedPeople, warningsFor } from '../data/backups/warnings.ts';
import type { RecordStore } from '../data/records/store.ts';
import { listFolders, newFolder } from './browse.ts';
import { isDue } from './due.ts';
import { newKeyFile } from './keyFile.ts';
import { checkFolder, isOtherDisk, leadsInto, lookAt } from './places.ts';
import type { Look } from './places.ts';
import { clearWork } from './round.ts';
import type { FolderOutcome, RoundJob } from './round.ts';
import { runRound } from './run.ts';
import type { RunningRound } from './run.ts';
import { findWarnings } from './warnings.ts';

interface BackupParts {
  store: Pick<RecordStore, 'db' | 'nowMs'>; accounts: Accounts;
  /** The data folder. */ data: string; /** The folder of the program. */ program: string; /** The file of `thread.ts`. */ thread: string; serverZone: string;
  /** After an admin has said that a restored copy goes on. */ switchOnHeld(): Promise<void>;
  /** Their number of unread notifications changed. */ inboxChanged(userId: Id<'user'>): void;
  /** For the log. */ onError(error: unknown): void; /** For tests. */ freeBytes?: (folder: string) => number;
}
type Progress = NonNullable<BackupsAnswer['running']>;
const purposeOf = (set: string): string => `backup:${set}`;

/** Copies of the whole installation: when, where, how they went, and who has to hear of it. The work itself is done in a thread of its own (`run.ts`). */
export class Backups {
  readonly #parts: BackupParts;
  #progress: Progress | null = null;
  #thread: RunningRound | null = null;
  #round: Promise<void> = Promise.resolve();
  #cleaning: Promise<unknown> = Promise.resolve();
  #isStopped = false;
  constructor(parts: BackupParts) { this.#parts = parts; }

  /** Every minute: a copy where one is due, and warnings. Nothing after a copy was restored, until an admin says so. */
  async round(): Promise<void> {
    const { store: { db, nowMs }, serverZone } = this.#parts;
    if (restorePause(db) || this.#isStopped) return;
    const { hour } = backupSettings(db);
    const encrypted = backupSets(db).some(({ isCurrent }) => isCurrent);
    const due = this.#progress ? [] : backupFolders(db).filter((folder) => isDue(folder, { nowMs, hour, zone: serverZone, encrypted }));
    const there: StoredFolder[] = [];
    for (const folder of due) if (await lookAt(folder.path)) there.push(folder); else this.#save([{ id: folder.id, problem: 'folderMissing', error: '' }]);
    if (there.length > 0 && !this.#progress) await this.#begin(there);
    await this.warn();
  }

  /** For whatever removes files: it waits for its next turn while a copy is being made, or files would be gone that the copy has to have. */
  async cleaning(work: () => Promise<unknown>): Promise<void> {
    if (this.#progress) return;
    const done = work();
    // Two at once, for example the hourly job and somebody who removes a snapshot: a copy waits for both.
    this.#cleaning = Promise.allSettled([this.#cleaning, done]);
    await done;
  }
  /** What it was writing has no valid name, and is made again after the next start. */
  async stop(): Promise<void> {
    this.#isStopped = true;
    await this.#thread?.stop();
    await this.#round;
  }

  async read(caller: Caller): Promise<BackupsAnswer> {
    requirePermission(this.#parts.accounts, caller, 'settings.manage');
    return this.#answer(caller);
  }

  async folders(caller: Caller, path: string | null): Promise<FolderList> {
    requirePermission(this.#parts.accounts, caller, 'settings.manage');
    return listFolders(path, this.#parts.data);
  }
  async newFolder(watched: () => Accounts, caller: Caller, { path, name }: { path: string; name: string }): Promise<FolderList> {
    requirePermission(this.#parts.accounts, caller, 'settings.manage');
    const made = await newFolder(path, name);
    recorded(watched(), { userId: callerId(caller), action: 'makeFolder', address: caller.address }, (note) => { note({ path: made.path }); made.make(); });
    return listFolders(made.path, this.#parts.data);
  }

  /** `watched`: tells the HTTP layer that there is an audit entry. Called right before it, so that a refusal before that is written by the HTTP layer. */
  async update(watched: () => Accounts, caller: Caller, { folders, password, keep, hour }: BackupsInput): Promise<BackupsAnswer> {
    const { store, accounts, data, program } = this.#parts;
    const { db } = store;
    requirePermission(accounts, caller, 'settings.manage');
    const known = new Set(backupFolders(db).map(({ path }) => path));
    const paths = folders && await this.#checked(folders, known, [data, program]);
    if (typeof password === 'string') checkNewPassword(password, ['Toastable', 'backup']);
    const made = typeof password === 'string' ? await newKeyFile(password, accounts.encryptionKey) : null;
    recorded(watched(), { userId: callerId(caller), action: 'updateBackups', address: caller.address }, (note) => {
      requirePermission(accounts, caller, 'settings.manage');
      const at = new Date(store.nowMs).toISOString();
      const before = backupSettings(db);
      if (paths) setBackupFolders(db, paths, at);
      setBackupSettings(db, { keep: keep ?? before.keep, hour: hour ?? before.hour });
      const set: StoredSet | null = made && { id: made.set, keyFile: made.keyFile, keySealed: encrypt(accounts.encryptionKey, purposeOf(made.set), made.setKey.toString('base64')) };
      if (password !== undefined) setCurrentSet(db, set, at);
      note({ ...(paths ? { folders: paths } : {}), ...(keep === undefined ? {} : { keep }), ...(hour === undefined ? {} : { hour }), ...(password === undefined ? {} : { encryption: password === null ? 'off' : 'new' }) });
    });
    return this.#answer(caller);
  }
  async #checked(folders: readonly string[], known: ReadonlySet<string>, closed: readonly string[]): Promise<string[]> {
    const found: { path: string; real: string }[] = [];
    // One that is there already may be out at the moment, like a stick.
    for (const [at, given] of folders.entries()) found.push(known.has(given) ? { path: given, real: given } : await checkFolder(given, at, closed));
    const names = found.map(({ path, real }) => new Set([path.toLowerCase(), real.toLowerCase()]));
    for (const [at, one] of names.entries()) {
      if (names.slice(0, at).some((other) => [...one].some((name) => other.has(name)))) throw new AppError('invalidValue', phrase('This folder is there twice.'), { path: ['folders', at] });
    }
    return found.map(({ path }) => path);
  }

  /** Answers at once. The state says how it goes. */
  async take(watched: () => Accounts, caller: Caller): Promise<BackupsAnswer> {
    const { db } = this.#parts.store;
    const folders = recorded(watched(), { userId: callerId(caller), action: 'takeBackup', address: caller.address }, () => {
      requirePermission(this.#parts.accounts, caller, 'settings.manage');
      if (restorePause(db)) throw new AppError('conflict', phrase('This is a restored copy. Say first that it is the one to go on with'));
      const chosen = backupFolders(db);
      if (chosen.length === 0) throw new AppError('conflict', phrase('Choose a folder for backups first'));
      if (this.#progress) throw new AppError('alreadyRunning', phrase('A backup is being made already'));
      return chosen;
    });
    void this.#begin(folders).then(() => this.warn()).catch((error: unknown) => { this.#parts.onError(error); });
    return this.#answer(caller);
  }

  /** Automations first: if the server stops in between, the pause is still there and somebody can say it again. */
  async endRestorePause(watched: () => Accounts, caller: Caller): Promise<BackupsAnswer> {
    const { store, accounts, switchOnHeld } = this.#parts;
    requirePermission(accounts, caller, 'settings.manage');
    if (!restorePause(store.db)) throw new AppError('conflict', phrase('Nothing is waiting'));
    const automations = heldAutomations(store.db).length;
    // Before the first transaction, or the HTTP layer would put an entry of its own into it.
    const own = watched();
    await switchOnHeld();
    recorded(own, { userId: callerId(caller), action: 'endRestorePause', address: caller.address }, (note) => {
      requirePermission(accounts, caller, 'settings.manage');
      endPause(store.db, new Date(store.nowMs).toISOString());
      note({ automations });
    });
    return this.#answer(caller);
  }

  #begin(folders: readonly StoredFolder[]): Promise<void> {
    this.#progress = { doneBytes: 0, totalBytes: null };
    return this.#round = this.#copy(folders).catch((error: unknown) => {
      this.#parts.onError(error);
      this.#save(folders.map(({ id }) => ({ id, problem: 'failed', error: '' })));
    }).finally(() => { this.#progress = null; this.#thread = null; });
  }
  async #copy(chosen: readonly StoredFolder[]): Promise<void> {
    const { store: { db, nowMs }, accounts: { encryptionKey }, data, program } = this.#parts;
    await this.#cleaning;
    const folders: StoredFolder[] = [];
    for (const folder of chosen) if (await leadsInto(folder.path, [data, program])) this.#save([{ id: folder.id, problem: 'insideData', error: '' }]); else folders.push(folder);
    if (this.#isStopped || folders.length === 0) return;
    const sets = backupSets(db).map((set) => ({ ...set, setKey: Buffer.from(decrypt(encryptionKey, purposeOf(set.id), set.keySealed), 'base64') }));
    const current = sets.find(({ isCurrent }) => isCurrent);
    const job: RoundJob = {
      data, installation: installationName(db), folders: folders.map(({ id, path }) => ({ id, path })), set: current ? { id: current.id, setKey: current.setKey, keyFile: current.keyFile } : null,
      keys: new Map(sets.map(({ id, setKey }) => [id, setKey])), keep: backupSettings(db).keep, nowMs,
    };
    this.#thread = runRound(job, this.#parts.thread, {
      onProgress: (doneBytes, totalBytes) => { this.#progress = { doneBytes, totalBytes }; },
      onSnapshotTaken: () => { afterSnapshot(db); },
    });
    const outcomes = await this.#thread.over;
    afterSnapshot(db);
    // Ended by us: nothing is wrong, and the next start tries again.
    this.#save(outcomes.filter((one) => 'done' in one || one.problem !== 'stopped'));
    if (backupFolders(db).every(({ id }) => outcomes.some((one) => one.id === id && 'done' in one))) {
      const needed = new Set(outcomes.flatMap((one) => ('done' in one ? one.done.sets : [])));
      this.#transaction(() => { forgetSets(db, needed); });
    }
  }
  #save(outcomes: readonly FolderOutcome[]): void {
    const { store: { db, nowMs }, onError } = this.#parts;
    const at = new Date(nowMs).toISOString();
    this.#transaction(() => {
      for (const one of outcomes) {
        saveFolderResult(db, one.id, 'done' in one ? { good: one.done, found: one.done, problem: null } : { good: null, found: null, problem: one.problem }, at);
      }
    });
    // A stick that is out is nothing for the log every five minutes.
    for (const one of outcomes) if ('problem' in one && one.problem !== 'folderMissing') onError(new Error(`Backup: ${one.problem} (${one.error})`));
  }
  #transaction(work: () => void): void { this.#parts.accounts.data.transaction(work); }

  /** Looks at the disks and at how old the copies are, and tells who manages the settings. */
  async warn(): Promise<void> {
    const { store, accounts, data, inboxChanged } = this.#parts;
    const { db, nowMs } = store;
    const users = accounts.data.users.list().filter(({ status }) => status === 'active');
    const since = users.map(({ createdAt }) => createdAt).sort()[0];
    if (since === undefined || this.#isStopped) return;
    const folders = backupFolders(db);
    const [own, ...others] = await Promise.all([data, ...folders.map(({ path }) => path)].map((path) => this.#look(path)));
    const seen = new Set(own ? [own.device] : []);
    const disks = own ? [{ folderId: null as string | null, path: null as string | null, freeBytes: own.freeBytes }] : [];
    for (const [at, look] of others.entries()) {
      const folder = folders[at];
      if (!look || !folder || seen.has(look.device)) continue;
      seen.add(look.device);
      disks.push({ folderId: folder.id, path: folder.path, freeBytes: look.freeBytes });
    }
    if (this.#isStopped) return;
    const warnings = findWarnings({ nowMs, folders, since, disks, before: warnedOf(db) });
    let changed: Id<'user'>[] = [];
    this.#transaction(() => { changed = setWarnings(store, users.filter(({ id }) => maySettings(accounts, id)).map(({ id }) => id), warnings); });
    for (const userId of changed) inboxChanged(userId);
  }
  /** Rights have changed. Whoever doesn't manage the settings any more sees no warnings from now on, because they name folders. */
  accessChanged(): void {
    const { store: { db }, accounts } = this.#parts;
    const people = warnedPeople(db).filter((id) => !maySettings(accounts, id));
    if (people.length > 0) this.#transaction(() => { dropWarnings(db, people); });
  }
  async #look(path: string): Promise<Look | null> {
    const look = await lookAt(path);
    return look && this.#parts.freeBytes ? { ...look, freeBytes: this.#parts.freeBytes(path) } : look;
  }

  async #answer(caller: Caller): Promise<BackupsAnswer> {
    const { store: { db }, data } = this.#parts;
    // Together with the folders: a round that ends while the disks are looked at would seem to be over and to have made no copy.
    const [stored, running] = [backupFolders(db), this.#progress];
    const hasPassword = backupSets(db).some(({ isCurrent }) => isCurrent);
    const [own, ...looks] = await Promise.all([data, ...stored.map(({ path }) => path)].map((path) => this.#look(path)));
    const pause = restorePause(db);
    return {
      ...backupSettings(db), hasPassword, running, leftOut: hasPassword ? null : sealedWithKey(db),
      folders: stored.map(({ path, good, copies, damagedCopies, openCopies, filesMissing, triedAt, problem }, at): BackupFolder => ({
        path, lastGood: good, copies, damagedCopies, filesMissing, problem: problem && { ...problem, lastTry: triedAt ?? problem.since }, freeBytes: looks[at]?.freeBytes ?? null,
        openElsewhere: (!hasPassword || openCopies > 0) && isOtherDisk(path, looks[at] ?? null, data, own ?? null),
      })),
      warnings: warningsFor(db, callerId(caller)),
      restored: pause && { ...pause, automations: heldAutomations(db).length },
    };
  }
}
/** At the start: a copy of the database can lie open there if the computer went off while a backup was made. */
export function forgetUnfinished(data: string): void { clearWork(data); }
