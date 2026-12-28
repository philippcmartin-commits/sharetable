import type { Id, OverviewContent } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { Row } from '../memory/statements.ts';
import { Pace } from '../moving/pace.ts';

interface TableContent extends OverviewContent { /** Of the record that was changed last. */ last: { at: string; by: Id<'user'> | null } | null }
/** Has every table that was there when the count began. */
export type Content = ReadonlyMap<Id<'table'>, TableContent>;
type Going = () => void;

const [FIRST, MOST] = [500, 20_000];
/** `at` and `modified_by` are those of the newest: with a single max() SQLite takes the other columns from the same row. octet_length() doesn't read long texts, only how long they are. */
const RECORDS = `SELECT table_id, count(*) AS total, count(deleted_at) AS trashed, sum(octet_length(cells) + octet_length(computed)) AS bytes, max(modified_at) AS at, modified_by
  FROM records WHERE rowid > ? AND rowid <= ? GROUP BY table_id`;
/** By the field, so records aren't looked up. Without a record it was uploaded and never saved. */
const FILES = `SELECT f.table_id, count(*) AS files, sum(a.size) AS bytes FROM attachments a JOIN fields f ON f.id = a.field_id
  WHERE a.rowid > ? AND a.rowid <= ? AND a.record_id IS NOT NULL GROUP BY f.table_id`;

/** Reads all records and files of the server in the order in which they lie in the file, in pieces. `going` throws if it should stop. */
export async function countContent(db: Database, going: Going): Promise<Content> {
  const tables = new Map<Id<'table'>, TableContent>(prepared(db, 'SELECT id FROM tables').all().map(({ id }) => [id as Id<'table'>, { records: 0, trashed: 0, dataBytes: 0, files: 0, fileBytes: 0, last: null }]));
  const add = (row: Row, work: (table: TableContent) => void): void => { const table = tables.get(row['table_id'] as Id<'table'>); if (table) work(table); };
  await inPieces(going, Number(prepared(db, 'SELECT max(rowid) AS last FROM records').get()?.['last']), (from, to) => {
    for (const row of prepared(db, RECORDS).all(from, to)) add(row, (table) => {
      table.records += Number(row['total']) - Number(row['trashed']);
      table.trashed += Number(row['trashed']);
      table.dataBytes += Number(row['bytes']);
      const at = String(row['at']);
      if (!table.last || at > table.last.at) table.last = { at, by: row['modified_by'] as Id<'user'> | null };
    });
  });
  await inPieces(going, Number(prepared(db, 'SELECT max(rowid) AS last FROM attachments').get()?.['last']), (from, to) => {
    for (const row of prepared(db, FILES).all(from, to)) add(row, (table) => { table.files += Number(row['files']); table.fileBytes += Number(row['bytes']); });
  });
  return tables;
}
/** Everything after `from` up to `last`, so many rows at once that nobody has to wait. Gaps in the numbers only cost a look at the index. */
export async function inPieces(going: Going, last: number, work: (from: number, to: number) => void, from = 0): Promise<void> {
  const pace = new Pace(FIRST, MOST);
  while (from < last) {
    going();
    await pace.piece((size) => { const to = Math.min(last, from + size); work(from, to); from = to; });
  }
}
