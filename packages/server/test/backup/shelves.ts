import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll } from 'vitest';
import type { BackupProblem } from '@sharetable/shared';
import { newKeyFile } from '../../src/backup/keyFile.ts';
import { takeRound } from '../../src/backup/round.ts';
import type { FolderOutcome, RoundJob } from '../../src/backup/round.ts';
import { copiesOn, filesOn, isWhole, shelfIn } from '../../src/backup/shelf.ts';
import { BackupTrouble } from '../../src/backup/trouble.ts';
import { openDatabase } from '../../src/db/open.ts';
import type { Database } from '../../src/db/open.ts';
import { dataFolder } from '../app/client.ts';

const open: Database[] = [];
// Before the folders go, which `client.ts` takes care of.
afterAll(() => { for (const db of open) if (db.isOpen) db.close(); });
export { dataFolder as folder } from '../app/client.ts';

/** Cheap, because the real cost has a test of its own. */
export const CHEAP_KEY = { N: 2 ** 14, r: 8, p: 1 };
export const DAY = 86_400_000;
export const INSTALLATION = 'a1b2c3d4e5f60718';
export type CopySet = NonNullable<RoundJob['set']>;
export async function newSet(password: string, installationKey: Buffer<ArrayBufferLike> = randomBytes(32)): Promise<CopySet> {
  const { set, ...rest } = await newKeyFile(password, installationKey, CHEAP_KEY);
  return { id: set, ...rest };
}

/** Everything below, with its content, so that two states can be compared. Works also for things whose names are not ours. */
export function contentOf(root: string): Record<string, string> {
  const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
  return Object.fromEntries(files.map((path) => [path.slice(root.length + 1).replaceAll('\\', '/'), createHash('sha256').update(readFileSync(path)).digest('hex')]));
}

/** A data folder with an open database and files, without a server. The thread is left out too: the same work, in small steps that a test can stop. */
export function place() {
  const [data, target] = [dataFolder(), dataFolder()];
  const db = openDatabase(join(data, 'sharetable.db'));
  open.push(db);
  db.exec(`INSERT INTO workspaces VALUES ('wsp', 'Studio', 1, 't', NULL); INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES ('bas', 'wsp', 'Work', 'UTC', 1, 't');
    INSERT INTO tables (id, base_id, name, position, created_at) VALUES ('tbl', 'bas', 'Tasks', 1, 't'); INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES ('fld', 'tbl', 'Files', 'attachment', '{}', 1, 't');`);
  const clock = { ms: Date.parse('2026-12-14T02:00:00.000Z') };
  const put = (where: string, content: string | Buffer): void => { mkdirSync(dirname(join(data, where)), { recursive: true }); writeFileSync(join(data, where), content); };
  const attach = (content: string | Buffer): string => {
    const [name, bytes] = [randomBytes(32).toString('hex'), Buffer.from(content as string)];
    put(`attachments/${name.slice(0, 2)}/${name}`, bytes);
    db.prepare("INSERT INTO attachments (id, field_id, storage_name, filename, media_type, size, sha256, uploaded_at) VALUES (?, 'fld', ?, 'a.txt', 'text/plain', ?, ?, 't')")
      .run(name, name, bytes.length, createHash('sha256').update(bytes).digest('hex'));
    return `attachments/${name.slice(0, 2)}/${name}`;
  };
  const sets: CopySet[] = [];
  const root = shelfIn(target, INSTALLATION).root;
  return {
    data, target, db, clock, put, attach, root, sets,
    /** The files that are stored for copies, without folders. */
    stored: (): string[] => (existsSync(join(root, 'files')) ? readdirSync(join(root, 'files'), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map(({ name }) => name).sort() : []),
    copies: (): string[] => (existsSync(join(root, 'copies')) ? readdirSync(join(root, 'copies')).sort() : []),
    /** What counts as good copies for the program itself. */
    good(): string[] {
      const shelf = shelfIn(target, INSTALLATION);
      return copiesOn(shelf, keysOf(sets)).filter((copy) => isWhole(copy, filesOn(shelf))).map(({ name }) => name);
    },
    async round(more: Partial<RoundJob> & { onStep?: (name: string) => void; onBytes?: () => void; freeBytes?: (path: string) => number } = {}): Promise<FolderOutcome[]> {
      const { onStep = () => {}, onBytes = () => {}, freeBytes, ...job } = more;
      return takeRound(
        { data, installation: INSTALLATION, folders: [{ id: 'one', path: target }], set: sets.at(-1) ?? null, keys: keysOf(sets), keep: 14, nowMs: clock.ms, ...job },
        { step: onStep, bytes: onBytes, expect: () => {}, snapshotTaken: () => {}, ...(freeBytes ? { freeBytes } : {}) },
      );
    },
    nextDay() { clock.ms += DAY; },
  };
}
const keysOf = (sets: readonly CopySet[]): Map<string, Uint8Array & Buffer> => new Map(sets.map(({ id, setKey }) => [id, Buffer.from(setKey)]));
export type Place = ReturnType<typeof place>;
export const problems = (outcomes: readonly FolderOutcome[]): (BackupProblem | 'done')[] => outcomes.map((one) => ('done' in one ? 'done' : one.problem));
export function doneOf([outcome]: readonly FolderOutcome[]) { if (!outcome || !('done' in outcome)) throw new Error(JSON.stringify(outcome)); return outcome.done; }
export const stopped = (): never => { throw new BackupTrouble('stopped'); };
/** Another byte at this place. */
export function changeByte(path: string, at: number): void { const bytes = readFileSync(path); bytes[at] = (bytes[at] ?? 0) ^ 1; writeFileSync(path, bytes); }
