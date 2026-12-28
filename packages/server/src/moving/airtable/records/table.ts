import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { PARCEL_LIMITS, phrase } from '@sharetable/shared';
import type { ParcelFile } from '@sharetable/shared';
import { Leftovers } from '../../../data/moving/parcel/left.ts';
import type { Progress } from '../../../data/moving/progress.ts';
import type { Room } from '../../files/place.ts';
import { AirtableTrouble, RECORDS_PER_PAGE } from '../api.ts';
import type { AirtableApi, RecordThere } from '../api.ts';
import type { PlannedTable } from '../plan.ts';
import { LineBreaks } from '../../reading/lineBreaks.ts';
import { filesOf, readRecord } from './cells.ts';
import type { Lose, ReadRecord } from './cells.ts';
import { readComments } from './comments.ts';
import type { Files } from './files.ts';
import type { People } from './people.ts';

/** Files that come at the same time. */
const FILES_AT_ONCE = 4;
/** How often a table is begun anew without getting any further than before. */
const MOST_IN_VAIN = 3;

interface ReadingTables {
  api: AirtableApi; baseId: string; folder: Room; files: Files; people: People; progress: Progress; left: Leftovers; readAt: string; withComments: boolean;
  /** How many records a link has at most, by field. */ mostLinks: Map<string, number>;
}
/** Expired: the list of Airtable is only good for a while, and then it has to be read from its beginning. */
const isExpired = (error: unknown): boolean => error instanceof AirtableTrouble && error.kind === 'expired';
const isTooLarge = (error: unknown): boolean => error instanceof AirtableTrouble && error.kind === 'tooLarge';

/** What one reading of a table has found. `records`: those in the file. The others are what is there, also if it doesn't come along. `comments` null: Airtable doesn't say. */
interface TableRead { records: number; there: { records: number; files: number; links: number; comments: number | null }; breaks: LineBreaks }

/** All records of a table into its file. */
export async function readTable(table: PlannedTable, around: ReadingTables): Promise<TableRead> {
  const { progress, left } = around;
  let [pageSize, furthest, inVain] = [RECORDS_PER_PAGE, 0, 0];
  for (;;) {
    // What was said about a table that is read again would count twice.
    const said = new Leftovers();
    const doneBefore = progress.done;
    const reached: TableRead = { records: 0, there: { records: 0, files: 0, links: 0, comments: 0 }, breaks: new LineBreaks() };
    try {
      await readOnce(table, { ...around, left: said }, pageSize, reached);
      for (const one of said.entries) left.add(one);
      if (said.more > 0) left.add({ where: table.there.name, what: 'other', how: 'missing', why: phrase('There was more than this list can hold'), count: said.more });
      return reached;
    } catch (error) {
      progress.add(doneBefore - progress.done);
      if (isTooLarge(error) && pageSize > 1) { pageSize = Math.max(1, Math.trunc(pageSize / 4)); continue; }
      if (!isExpired(error)) throw error;
      inVain = reached.records > furthest ? 0 : inVain + 1;
      if (inVain >= MOST_IN_VAIN) throw error;
      furthest = Math.max(furthest, reached.records);
    }
  }
}

async function readOnce(table: PlannedTable, around: ReadingTables, pageSize: number, reached: TableRead): Promise<void> {
  const { api, baseId, folder, people, progress, left, readAt, withComments, mostLinks } = around;
  const where = table.there.name;
  const { there: counted, breaks } = reached;
  const file = await open(join(folder.path, 'records', `${table.id}.jsonl`), 'w');
  let written = 0;
  try {
    const lost = (one: unknown): void => { counted.records += 1; left.add({ where, what: 'record', how: 'missing', why: phrase('This record can’t be read'), original: one }); };
    for await (const page of api.records(baseId, table.there.id, pageSize, lost)) {
      progress.check();
      const read = page.map((there): { there: RecordThere; of: ReadRecord } => {
        const lose: Lose = (field, value, why, what = 'value') => { left.add({ where: `${where} / ${field.there.name}`, what, how: 'missing', why, original: { record: there.id, value } }); };
        return { there, of: readRecord(there, table.fields, { people, readAt, lose }) };
      });
      await fetchFiles(read, table, around);
      // Without a single number nobody knows who has comments, so everybody is asked.
      const saysNothing = page.every((one) => one.comments === null);
      let lines = '';
      counted.records += page.length;
      for (const { there, of: { record, there: own } } of read) {
        counted.files += own.files;
        counted.links += own.links;
        if (withComments && (saysNothing || (there.comments ?? 0) > 0)) {
          const all = await api.comments(baseId, table.there.id, there.id);
          counted.comments = (counted.comments ?? 0) + all.length;
          const comments = readComments(all, people, (one, why) => { left.add({ where: `${where} / Comments`, what: 'value', how: 'missing', why, original: one }); });
          if (comments.length > 0) record.comments = comments;
        }
        if (!withComments) counted.comments = counted.comments === null || saysNothing ? null : counted.comments + (there.comments ?? 0);
        for (const { field } of table.fields) breaks.see(field, record.cells[field.id]);
        for (const { field, reads } of table.fields) if (reads.how === 'links') { const linked = record.cells[field.id]; if (Array.isArray(linked)) mostLinks.set(field.id, Math.max(mostLinks.get(field.id) ?? 0, linked.length)); }
        const line = JSON.stringify(record);
        if (Buffer.byteLength(line) > PARCEL_LIMITS.lineBytes) { left.add({ where, what: 'record', how: 'missing', why: phrase('This record is too large'), original: { record: there.id } }); continue; }
        lines += `${line}\n`;
        reached.records += 1;
      }
      const bytes = Buffer.from(lines);
      folder.take(bytes.length);
      written += bytes.length;
      await file.writeFile(bytes);
      progress.add(page.length);
    }
  } catch (error) { folder.give(written); throw error; } finally { await file.close(); }
}

/** Soon after their page, because an address of a file is only good for some hours. */
async function fetchFiles(read: readonly { there: RecordThere; of: ReadRecord }[], table: PlannedTable, { api, baseId, files, left, progress }: ReadingTables): Promise<void> {
  const work: (() => Promise<void>)[] = [];
  for (const { there, of: { record, files: wanted } } of read) for (const [fieldId, all] of wanted) {
    const field = table.fields.find((one) => one.field.id === fieldId);
    if (!field) continue;
    const here: (ParcelFile | null)[] = all.map(() => null);
    all.forEach((file, index) => {
      work.push(async () => {
        here[index] = await files.fetch({
          file, again: () => addressNow(api, [baseId, table.there.id, there.id], field.there.id, file.id),
          lose: (why) => { left.add({ where: `${table.there.name} / ${field.there.name}`, what: 'file', how: 'missing', why, original: { record: there.id, file: file.filename } }); },
        });
        const saved = here.filter((one) => one !== null);
        if (saved.length > 0) record.cells[fieldId] = saved;
      });
    });
  }
  let next = 0;
  const failed: unknown[] = [];
  const worker = async (): Promise<void> => {
    for (let job = work[next++]; job && failed.length === 0; job = work[next++]) { try { progress.check(); await job(); } catch (error) { failed.push(error); } }
  };
  // Nobody may still write into the folder when this is over.
  await Promise.all(Array.from({ length: FILES_AT_ONCE }, worker));
  if (failed.length > 0) throw failed[0];
}
async function addressNow(api: AirtableApi, [baseId, tableId, recordId]: readonly [string, string, string], fieldId: string, fileId: string): Promise<string | null> {
  try { return filesOf(await api.record(baseId, tableId, recordId), fieldId).find((one) => one.id === fileId)?.address ?? null; } catch (error) {
    // The record is gone since its page came.
    if (error instanceof AirtableTrouble && error.kind === 'gone') return null;
    throw error;
  }
}
