import { chmodSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';

/** One file of a program. `runs`: elsewhere than on Windows it needs the right to be started. */
interface Entry { path: string; size: number; runs: boolean }
const LENGTH_BYTES = 4;
/** Far more than the program has. */
const MOST_UNPACKED = 1_500_000_000;

/** Names that mean the same on every system, and never another folder. Windows drops a dot at the end, and gives a few names to devices. */
const isPart = (part: string): boolean => /^[A-Za-z0-9_@+.,-]{1,120}$/.test(part) && !/^\.+$|\.$/.test(part) && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part);
const isEntry = (one: unknown): one is Entry => {
  const { path, size, runs } = (one ?? {}) as Partial<Record<keyof Entry, unknown>>;
  return typeof path === 'string' && path.length <= 400 && path.split('/').every(isPart) && Number.isInteger(size) && (size as number) >= 0 && typeof runs === 'boolean';
};

/** The folder of a program in one file: the length of the list, the list, then the files one after the other. All of it packed. */
export function packed(folder: string, level = 9): Buffer {
  const paths = readdirSync(folder, { recursive: true }).map((path) => String(path).replaceAll('\\', '/')).filter((path) => statSync(join(folder, path)).isFile()).sort();
  const files = paths.map((path) => readFileSync(join(folder, path)));
  const list = paths.map((path, index): Entry => ({ path, size: files[index]?.length ?? 0, runs: path === 'node' || (statSync(join(folder, path)).mode & 0o100) !== 0 }));
  for (const one of list) if (!isEntry(one)) throw new Error(`"${(one as Entry).path}" can't be in a pack`);
  const names = Buffer.from(JSON.stringify(list));
  const length = Buffer.alloc(LENGTH_BYTES);
  length.writeUInt32BE(names.length);
  return gzipSync(Buffer.concat([length, names, ...files]), { level });
}

/** Into a new folder. Everything is looked at before the first file is written, and if writing fails nothing of it is left. */
export function unpack(pack: Buffer, folder: string): void {
  const all = gunzipSync(pack, { maxOutputLength: MOST_UNPACKED });
  const start = LENGTH_BYTES + (all.length < LENGTH_BYTES ? Infinity : all.readUInt32BE(0));
  if (start > all.length) throw new Error('The pack is not whole');
  const list = JSON.parse(all.toString('utf8', LENGTH_BYTES, start)) as unknown;
  if (!Array.isArray(list) || !list.every(isEntry)) throw new Error('The pack has a name in it that is not possible');
  if (new Set(list.map(({ path }) => path.toLowerCase())).size !== list.length || list.reduce((sum, { size }) => sum + size, start) !== all.length) throw new Error('The pack is not whole');
  mkdirSync(folder, { recursive: true });
  try {
    let at = start;
    for (const { path, size, runs } of list) {
      const file = join(folder, path);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, all.subarray(at, at + size), { flag: 'wx' });
      if (runs && process.platform !== 'win32') chmodSync(file, 0o755);
      at += size;
    }
  } catch (error) { rmSync(folder, { recursive: true, force: true, maxRetries: 5 }); throw error; }
}
