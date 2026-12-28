import { mkdir, open } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { PARCEL_LIMITS, phrase } from '@sharetable/shared';
import { readDirectory } from './directory.ts';
import type { ZipEntry } from './directory.ts';
import { BrokenZip } from './format.ts';
import { contentOf } from './read.ts';

const DESCRIPTION = 'parcel.json';
/** The only names that are ever written to the disk. Everything else in the ZIP is left alone, for example a README or what a Mac adds. */
const TAKEN = /^(parcel\.json|records\/tbl[A-Za-z0-9]{14}\.jsonl|files\/[a-z0-9]{16,64})$/;

/** The parts of a parcel in a ZIP file, by their place in the parcel. People pack the files or the folder around them, so both are fine. */
export interface ZippedParcel { zip: string; parts: ReadonlyMap<string, ZipEntry>; /** Unpacked. */ bytes: number }

export async function openParcel(zip: string, check?: () => void): Promise<ZippedParcel> {
  const file = await open(zip, 'r');
  let entries: ZipEntry[];
  try { entries = await readDirectory(file, check); } finally { await file.close(); }
  const files = entries.filter((entry) => !entry.isFolder);
  const places = files.filter(({ path }) => /^([^/]+\/)?parcel\.json$/.test(path)).map(({ path }) => path.slice(0, -DESCRIPTION.length));
  // One beside the folder counts more than one inside of it.
  const inside = places.includes('') ? '' : places[0];
  if (inside === undefined && files.some(({ path }) => path.startsWith('xl/'))) throw new BrokenZip(phrase('This is a spreadsheet, not a parcel. Save each of its sheets as a CSV file and send those'));
  if (inside === undefined) throw new BrokenZip(phrase('There is no parcel.json in this ZIP file'));
  if (inside !== '' && places.length > 1) throw new BrokenZip(phrase('There are several parcels in this ZIP file. Send one after the other'));
  const parts = new Map(files.flatMap((entry) => { const path = entry.path.startsWith(inside) ? entry.path.slice(inside.length) : ''; return TAKEN.test(path) ? [[path, entry] as const] : []; }));
  if (parts.get(DESCRIPTION)!.size > PARCEL_LIMITS.describeBytes) throw new BrokenZip(phrase('The file parcel.json is too long'));
  return { zip, parts, bytes: [...parts.values()].reduce((sum, { size }) => sum + size, 0) };
}

export async function descriptionIn({ zip, parts }: ZippedParcel): Promise<string> {
  const pieces: Buffer[] = [];
  for await (const piece of contentOf(zip, parts.get(DESCRIPTION)!)) pieces.push(piece);
  return Buffer.concat(pieces).toString('utf8');
}

/** Writes it into a new folder. `wrote` hears of every piece and can stop the work. */
export async function unzipParcel({ zip, parts }: ZippedParcel, folder: string, wrote: (bytes: number) => void): Promise<void> {
  await mkdir(folder, { recursive: true });
  for (const name of ['records', 'files']) await mkdir(join(folder, name), { recursive: true });
  for (const [path, entry] of parts) {
    const to = join(folder, path);
    // `TAKEN` has checked the name. This is for whoever changes it one day.
    if (![folder, join(folder, 'records'), join(folder, 'files')].includes(dirname(to))) throw new Error('A parcel has no such place');
    await pipeline(async function* counted() { wrote(0); for await (const piece of contentOf(zip, entry)) { wrote(piece.length); yield piece; } }, createWriteStream(to, { flags: 'wx' }));
  }
}
