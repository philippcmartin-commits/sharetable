import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { copyFile, mkdir, open, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Id, Parcel, ParcelFile } from '@sharetable/shared';
import { afterAll } from 'vitest';
import { packBase } from '../../src/data/moving/pack/pack.ts';
import type { Packed } from '../../src/data/moving/pack/pack.ts';
import type { ParcelTarget } from '../../src/data/moving/parcel/source.ts';
import { Progress } from '../../src/data/moving/progress.ts';
import type { Database } from '../../src/db/open.ts';

const folders: string[] = [];
afterAll(() => { for (const folder of folders) rmSync(folder, { recursive: true, force: true }); });
export function parcelFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'sharetable-parcel-'));
  folders.push(folder);
  return folder;
}
/** `filePath`: where a file of the storage is. */
function folderTarget(folder: string, filePath: (storageName: string) => string): ParcelTarget {
  return {
    async records(tableId, pieces) {
      await mkdir(join(folder, 'records'), { recursive: true });
      const out = await open(join(folder, 'records', `${tableId}.jsonl`), 'w');
      try { for await (const piece of pieces) await out.write(`${piece}\n`); } finally { await out.close(); }
    },
    async file({ path }: ParcelFile, storageName) {
      await mkdir(join(folder, 'files'), { recursive: true });
      await copyFile(filePath(storageName), join(folder, 'files', path));
    },
    async describe(parcel) { await writeFile(join(folder, 'parcel.json'), JSON.stringify(parcel)); },
  };
}
/** Into a new folder. `attachments`: the folder of the server. */
export async function packed(db: Database, baseId: Id<'base'>, attachments: string): Promise<Packed & { folder: string }> {
  const folder = parcelFolder();
  const target = folderTarget(folder, (name) => join(attachments, name.slice(0, 2), name));
  return { folder, ...await packBase({ db, baseId, target, progress: new Progress(), nowMs: Date.parse('2026-12-14T09:00:00.000Z') }) };
}
/** Writes one by hand. `lines`: of each table, as objects or as text. */
export function written(parcel: object | string, lines: Record<string, (object | string)[]> = {}, files: Record<string, string> = {}): string {
  const folder = parcelFolder();
  writeFileSync(join(folder, 'parcel.json'), typeof parcel === 'string' ? parcel : JSON.stringify(parcel));
  mkdirSync(join(folder, 'records'));
  mkdirSync(join(folder, 'files'));
  for (const [table, some] of Object.entries(lines)) writeFileSync(join(folder, 'records', `${table}.jsonl`), some.map((line) => (typeof line === 'string' ? line : JSON.stringify(line))).join('\n'));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(folder, 'files', name), content);
  return folder;
}
const ID = /(?<![A-Za-z0-9])(?:app|tbl|fld|viw|sel|rec|itf|pag|wfl|stp|att|usr)[A-Za-z0-9]{14}(?![A-Za-z0-9])|(?<![a-f0-9])[a-f0-9]{64}(?![a-f0-9])/g;
export const idsIn = (text: string): Set<string> => new Set(text.match(ID));
/** Everything of a parcel as text, with a number for each ID in the order in which they come. So two parcels of the same base are the same text. */
export function withoutIds(folder: string): { parcel: Parcel; text: string; raw: string } {
  const parcel = JSON.parse(readFileSync(join(folder, 'parcel.json'), 'utf8')) as Parcel;
  const { left: _, from: __, ...rest } = parcel;
  const records = parcel.tables.map((table) => { try { return readFileSync(join(folder, 'records', `${table.id}.jsonl`), 'utf8'); } catch { return ''; } });
  const raw = [JSON.stringify({ ...rest, people: [] }, null, 1), ...records].join('\n');
  const numbers = new Map<string, number>();
  const text = raw.replace(ID, (id) => { if (!numbers.has(id)) numbers.set(id, numbers.size); return `${id.length === 64 ? 'file' : id.slice(0, 3)}#${numbers.get(id)}`; });
  return { parcel, text, raw };
}
export const filesIn = (folder: string): string[] => (existsSync(folder) ? readdirSync(folder, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name) : []);
