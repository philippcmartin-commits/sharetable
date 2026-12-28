import { createWriteStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { cutShort, PARCEL_LIMITS, PARCEL_VERSION, phrase } from '@sharetable/shared';
import type { Parcel, ParcelField, ParcelTable } from '@sharetable/shared';
import { Leftovers } from '../../data/moving/parcel/left.ts';
import { MoveEnded } from '../../data/moving/progress.ts';
import type { Progress } from '../../data/moving/progress.ts';
import type { Room } from '../files/place.ts';
import { readRow, withFiles } from './cells.ts';
import type { Around } from './cells.ts';
import { planFields } from './computed.ts';
import type { PlannedTable, TableThere } from './computed.ts';
import { entriesOf } from '../reading/entries.ts';
import { Examples } from '../reading/examples.ts';
import { LineBreaks } from '../reading/lineBreaks.ts';
import { FileFetch } from './files.ts';
import { fieldId, tableId, userId } from './ids.ts';
import { BaserowProblem } from './problem.ts';
import { BaserowServer } from './server.ts';
import type { BaserowDatabase, BaserowPerson, ServerOptions } from './server.ts';
import { planView } from './views.ts';

export type WebParts = Pick<ServerOptions, 'limits' | 'clock' | 'resolve' | 'ca'>;
interface Reading {
  server: Pick<ServerOptions, 'address' | 'login' | 'allowed'>; databaseId: number; base: { name: string | null; timeZone: string }; /** Other servers with files that the person has agreed to. */ fileHosts: readonly string[];
  room: Room; now: string; web?: WebParts;
}

/** One database of a Baserow server as a parcel. Everything that goes wrong for good ends the move, and a table that can't be read is one of those: half a base would look like a whole one. */
export async function readBaserow(reading: Reading, progress: Progress): Promise<string> {
  try { return await write(reading, progress); } catch (error) { throw error instanceof BaserowProblem ? new MoveEnded(error.why) : error; }
}

async function write({ server: options, databaseId, base, fileHosts, room, now, web = {} }: Reading, progress: Progress): Promise<string> {
  const { signal } = progress;
  progress.begin('reading');
  const server = new BaserowServer({ ...web, ...options, signal });
  const { databases, people: members } = await server.databases();
  const database = databases.find(({ id }) => id === databaseId);
  if (!database || database.tables.length === 0) throw new BaserowProblem('gone', phrase('This database is not there'));
  const folder = join(room.path, 'parcel');
  await mkdir(join(folder, 'records'), { recursive: true });
  await mkdir(join(folder, 'files'));
  const left = new Leftovers();
  sayWhatIsNeverRead(server.kind, database, left);

  const [there, counts] = await tablesOf(server, database, progress);
  progress.begin('reading', counts.reduce((sum, count) => sum + count, 0));
  const tables = planFields(there, left);
  const around: Around = { left, people: new Map(), several: new Set(), now, breaks: new LineBreaks(), digits: new Examples(), there: { files: 0, links: 0 } };
  const seen = { tables: there.length, fields: there.reduce((sum, { fields }) => sum + fields.length, 0), records: 0 };
  /** null: a database token doesn't see them. */ let seenViews: number | null = server.kind === 'token' ? null : 0;
  const files = new FileFetch({ ...web, origin: server.origin, allowed: options.allowed, hosts: fileHosts, signal, room, left });
  const written: ParcelTable[] = [];
  for (const table of tables) {
    const { views, count } = seenViews === null ? { views: [], count: 0 } : await viewsOf(server, table, left);
    if (seenViews !== null) seenViews += count;
    const { records, there: rows } = await writeRows(join(folder, 'records', `${tableId(table.there.id)}.jsonl`), { server, table, around, files, room, progress });
    seen.records += rows;
    written.push({ id: tableId(table.there.id), name: table.there.name, description: '', primaryFieldId: fieldId(table.there.fields[0]?.id ?? 0), nextNumber: null, views, records, fields: fieldsOf(table, around) });
  }
  const parcel: Parcel = {
    format: 'sharetable-parcel', version: PARCEL_VERSION, from: { program: 'Baserow', id: String(databaseId), readAt: now }, // no text
    base: { name: base.name ?? (cutShort(database.name.trim(), 255) || 'Baserow'), timeZone: base.timeZone }, tables: written, automations: [], interfaces: [], // no text
    people: peopleOf(around, database.workspace ? members.get(database.workspace.id) ?? [] : []), left: entriesOf(left, database.name),
    counted: { ...seen, ...around.there, ...(seenViews === null ? {} : { views: seenViews }) },
  };
  const text = JSON.stringify(parcel);
  room.take(Buffer.byteLength(text));
  await writeFile(join(folder, 'parcel.json'), text);
  return folder;
}

/** With how many rows each has. */
export async function tablesOf(server: BaserowServer, database: BaserowDatabase, progress?: Progress): Promise<[TableThere[], number[]]> {
  const [tables, counts]: [TableThere[], number[]] = [[], []];
  for (const { id, name } of database.tables) {
    progress?.check();
    tables.push({ id, name, fields: await server.fields(id) });
    counts.push(await server.count(id));
  }
  return [tables, counts];
}
export function sayWhatIsNeverRead(kind: BaserowServer['kind'], { name }: BaserowDatabase, left: Leftovers): void {
  if (kind === 'token') {
    left.add({ where: name, what: 'view', how: 'missing', why: phrase('A database token doesn’t read views, the name of the database or the addresses of people. Sign in with an email address and a password for those') });
  }
  left.add({ where: name, what: 'other', how: 'changed', why: phrase('Reading Baserow was only tested against an imitation, never with a real server. Compare the numbers of records, and a few of them') });
  left.add({ where: name, what: 'other', how: 'missing', why: phrase('Comments, the history of rows, the trash, webhooks and who may do what are not read') });
  left.add({ where: name, what: 'other', how: 'changed', why: phrase('Baserow only says when and by whom a row was made if the table has a field for that. All other records count as made now, by nobody') });
}

async function viewsOf(server: BaserowServer, table: PlannedTable, left: Leftovers): Promise<{ views: ParcelTable['views']; count: number }> {
  const views: ParcelTable['views'] = [];
  const [all, most] = [await server.views(table.there.id), PARCEL_LIMITS.views];
  if (all.length > most) left.add({ where: table.there.name, what: 'view', how: 'missing', why: phrase('A table takes {most} views', { most: String(most) }), count: all.length - most, original: all.slice(most).map(({ name }) => name) });
  for (const view of all.slice(0, most)) {
    const planned = planView(table, view, view.type === 'form' ? {} : await server.viewFields(view.id), left);
    if (planned) views.push(planned);
  }
  return { views, count: all.length };
}
/** Only now it is known what the values of a field are really like: links to several records, texts with several lines, numbers with too many digits. */
function fieldsOf({ there, fields }: PlannedTable, { several, left, breaks, digits }: Around): ParcelField[] {
  if (fields.length === 0) return [{ id: fieldId(there.fields[0]?.id ?? 0), name: 'Name', description: '', type: 'text', options: {}, compare: false }]; // no text
  return fields.map(({ field }) => {
    const where = `${there.name} / ${field.name}`;
    digits.say(field.id, left, { where, what: 'value', how: 'changed', why: phrase('A number has about 17 digits here, so the last ones of these are different') });
    if (field.type !== 'link' || !(field.options as { single: boolean }).single || !several.has(field.id)) return breaks.settle(field, where, left);
    left.add({ where, what: 'field', how: 'changed', why: phrase('It takes several records here, because some rows already had more than one') });
    return { ...field, options: { ...(field.options as object), single: false } };
  });
}
function peopleOf({ people }: Around, members: readonly BaserowPerson[]): Parcel['people'] {
  const known = new Map(members.map((member) => [member.id, member]));
  return [...people].slice(0, PARCEL_LIMITS.people).map(([id, name]) => ({
    id: userId(id), name: (known.get(id)?.name || name).slice(0, 500), email: known.get(id)?.email?.slice(0, 500) ?? null,
  }));
}

interface Rows { server: BaserowServer; table: PlannedTable; around: Around; files: FileFetch; room: Room; progress: Progress }
async function writeRows(path: string, { server, table, around, files, room, progress }: Rows): Promise<{ records: number; /** As the server counts them. */ there: number }> {
  const hasNumbers = table.fields.some(({ field }) => field.type === 'autonumber');
  // If a row is deleted or moved while we read, one can come twice, or be passed over.
  const seen = new Set<number>();
  let [first, last] = [-1, 0];
  await pipeline(async function* lines() {
    for await (const { rows, count } of server.rows(table.there.id, table.without.map(({ id }) => id))) {
      progress.check();
      if (first < 0) first = count;
      last = count;
      const read = rows.filter(({ id }) => !seen.has(id)).map((row) => { seen.add(row.id); return readRow(table, row, around, hasNumbers ? null : seen.size); });
      const wanted = read.flatMap((one) => one.files.flatMap(({ column, files: list }) => list.map((file) => ({ one, column, file, where: `${table.there.name} / ${column.there.name}` }))));
      const got = await files.fetch(wanted);
      for (const { record, files: columns } of read) for (const { column } of columns) withFiles(record, column, wanted.flatMap((one, at) => (one.one.record === record && one.column === column && got[at] ? [got[at]] : [])));
      const text = read.map(({ record }) => `${JSON.stringify(record)}\n`).join('');
      room.take(Buffer.byteLength(text));
      yield text;
      progress.add(rows.length);
    }
  }, createWriteStream(path));
  if (first !== last || seen.size !== last) around.left.add({ where: table.there.name, what: 'record', how: 'changed', why: phrase('Somebody changed this table while it was read. Compare the number of records, or import it again') });
  return { records: seen.size, there: last };
}
