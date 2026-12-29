import { AppError, newId, parcelSchema, phrase, snapshotSchema } from '@toastable/shared';
import type { ArrivalReport, Counted, Id, Parcel } from '@toastable/shared';
import { inTransaction } from '../../../db/open.ts';
import type { Database } from '../../../db/open.ts';
import { calculateAll } from '../../calculation/slices.ts';
import type { FileFolder } from '../../files/folder.ts';
import type { StorageUse } from '../../files/storage.ts';
import { storedLook } from '../../looks/rows.ts';
import { prepared } from '../../memory/statements.ts';
import { RecordStore } from '../../records/store.ts';
import { nextPosition } from '../../structure/request.ts';
import { readJson } from '../parcel/json.ts';
import { Leftovers } from '../parcel/left.ts';
import { Renewal } from '../parcel/renew.ts';
import { BrokenParcel } from '../parcel/source.ts';
import type { ParcelSource } from '../parcel/source.ts';
import { MoveEnded } from '../progress.ts';
import type { Progress } from '../progress.ts';
import { arriveAutomations, connectButtons, publishAutomations } from './automations.ts';
import { compareResults } from './compare.ts';
import { ArrivingFiles } from './files.ts';
import { arrivalGate } from './gate.ts';
import { arriveLinks } from './links.ts';
import { fittingName } from './names.ts';
import { arrivePages, publishPages } from './pages.ts';
import { ArrivingPeople } from './people.ts';
import type { PeopleChoice } from './people.ts';
import { arrivePictures } from './pictures.ts';
import { arrivePlaces } from './places.ts';
import { arriveRecords } from './records.ts';
import type { Unpacking } from './records.ts';
import { removeArriving } from './remove.ts';
import { arriveStructure, renewRecordsIn } from './structure.ts';
import type { Structure } from './structure.ts';
import { arriveViews } from './views.ts';

interface UnpackParts { db: Database; files: FileFolder; use: StorageUse; clock: () => number }
interface UnpackRequest {
  source: ParcelSource; workspaceId: Id<'workspace'>; /** Who gets the new base. */ userId: Id<'user'>; /** null: as in the parcel. */ name: string | null; people: PeopleChoice;
  storageBytes: number;
  /**
   * Last, inside the transaction that opens the base to everybody, with the new IDs of the old things. For rights that belong to it. Throws if the
   * person may not make a base there any more, and then nothing of it is left.
   */
  opening(baseId: Id<'base'>, name: string, renewal: Renewal): void;
}
interface Arrived { baseId: Id<'base'>; name: string; report: ArrivalReport }

/**
 * Makes a new base of a parcel. Until the last moment nobody can see it. Whatever goes wrong, nothing of it stays: neither rows nor files.
 * After a crash `removeArriving` does the same at the next start.
 */
export async function unpackParcel(parts: UnpackParts, request: UnpackRequest, progress: Progress): Promise<Arrived> {
  const { db, files, use, clock } = parts;
  progress.begin('reading');
  const parcel = readParcel(await request.source.describe(), request.source.isSnapshot ? snapshotSchema : parcelSchema);
  const baseId = newId('base');
  const arriving = new ArrivingFiles({ db, source: request.source, files, use, storageBytes: request.storageBytes });
  try {
    return await build(parts, request, progress, { parcel, baseId, arriving });
  } catch (error) {
    await arriving.removeFresh();
    await removeArriving(db, files, baseId);
    throw error instanceof AppError && (error.code === 'notFound' || error.code === 'notAllowed') ? new MoveEnded('changed') : error;
  }
}

function readParcel(text: string, schema: typeof parcelSchema): Parcel {
  const json = readJson(text);
  if (!json) throw new BrokenParcel('parcel.json cannot be read'); // no text
  const parsed = schema.safeParse(json.value);
  // no text
  if (!parsed.success) throw new BrokenParcel(`parcel.json is not a parcel: ${parsed.error.issues[0]?.path.join('.') ?? ''} ${parsed.error.issues[0]?.message ?? ''}`);
  return parsed.data;
}

async function build({ db, files, clock }: UnpackParts, request: UnpackRequest, progress: Progress, { parcel: sent, baseId, arriving }: { parcel: Parcel; baseId: Id<'base'>; arriving: ArrivingFiles }): Promise<Arrived> {
  const [renewal, left, now] = [new Renewal(), new Leftovers(), new Date(clock()).toISOString()];
  for (const one of sent.left) left.add(one);
  const name = request.name ?? fittingName(sent.base.name, 'Base'); // no text
  progress.begin('tables');
  inTransaction(db, () => {
    if (!prepared(db, 'SELECT 1 FROM workspaces WHERE id = ? AND deleted_at IS NULL').get(request.workspaceId)) throw new MoveEnded('changed');
    prepared(db, 'INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at, deleted_at, arriving) VALUES (?, ?, ?, ?, ?, ?, ?, 1)').run(baseId, request.workspaceId, name, sent.base.timeZone, 0, now, now);
  });
  const parcel = await arrivePictures({ db, baseId, files, arriving, renewal, left, progress, userId: request.userId, now }, sent);
  prepared(db, 'UPDATE bases SET look = ? WHERE id = ?').run(storedLook(renewal.inside(parcel.base.look)), baseId);
  const people = new ArrivingPeople({ db, baseId, renewal, left, now }, request.people, parcel.people);
  knowSettings(db, parcel, renewal, people, baseId);
  const structure = await arriveStructure(db, { id: baseId, timeZone: parcel.base.timeZone }, parcel, renewal, left, now);

  const around: Unpacking = { db, baseId, source: request.source, renewal, people, files: arriving, left, progress, now, userId: request.userId };
  const total = parcel.tables.reduce((sum, table) => sum + table.records, 0);
  const counts = { records: 0, filesThere: 0, files: 0, commentsThere: 0, comments: 0, lost: 0 };
  progress.begin('records', total);
  for (const table of structure.tables) await arriveRecords(around, table, counts);
  progress.begin('links', total);
  for (const table of structure.tables) await arriveLinks(around, structure.schema, table, counts);
  renewRecordsIn(db, structure.schema, renewal);
  for (const old of renewal.missingRecords) left.add({ where: phrase('Filters, conditions and scripts', {}), what: 'value', how: 'missing', why: phrase('They name a record that is not there'), original: old });

  // It calculates nothing by itself, because everything is worked out once and no record changes after that.
  const store = new RecordStore({ db, clock, recalculate: () => undefined, maxRecordsInMemory: Infinity, arriving: true, onListenerError: (error) => { throw error; } });
  await workOut(store, baseId, structure, progress);

  progress.begin('views');
  const making = { store, baseId, gate: arrivalGate(store, baseId, request.userId), renewal, left, progress };
  let views = 0;
  const seenViews = new Set<string>();
  for (const table of structure.tables) views += await arriveViews(making, table, seenViews);
  const automations = await arriveAutomations(making, parcel.automations);
  connectButtons(making, structure.tables, automations);
  const pages = await arrivePages(making, parcel.interfaces, automations.map((one) => one.id));
  arrivePlaces(making, parcel.extensionPlaces ?? []);
  const secrets = await publishAutomations(making, automations);
  await publishPages(making, pages);

  progress.begin('comparing', total);
  const compared: ArrivalReport['compared'] = [];
  for (const table of structure.tables) compared.push(...await compareResults(around, store, table));

  const links = Number(prepared(db, 'SELECT count(*) AS n FROM links l JOIN fields f ON f.id = l.link_field_id JOIN tables t ON t.id = f.table_id WHERE t.base_id = ?').get(baseId)?.['n']);
  // What was lost while the other program was read isn't in the parcel any more, so its reader has counted it.
  const count = (what: Counted, there: number, here: number): ArrivalReport['counts'][number] => ({ what, there: parcel.counted?.[what] ?? there, here });
  const sum = (of: (table: Parcel['tables'][number]) => number): number => parcel.tables.reduce((all, table) => all + of(table), 0);
  const report: ArrivalReport = {
    from: parcel.from, arrivedAt: now, compared, secrets, left: left.entries, more: left.more,
    counts: [
      count('tables', parcel.tables.length, structure.tables.length), count('fields', sum((table) => table.fields.length), structure.tables.reduce((all, table) => all + table.fields.size, 0)),
      count('views', sum((table) => table.views.length), views), count('records', total, counts.records), count('links', links + counts.lost, links), count('files', counts.filesThere, counts.files),
      // Most parcels have none, and then nobody misses them.
      ...((parcel.counted?.comments ?? counts.commentsThere) > 0 ? [count('comments', counts.commentsThere, counts.comments)] : []),
      count('automations', parcel.automations.length, automations.length), count('interfaces', parcel.interfaces.length, pages.interfaces),
      count('pages', parcel.interfaces.reduce((all, one) => all + one.pages.length, 0), pages.pages.length),
    ],
  };
  open(db, request, { baseId, name, renewal, report, now, progress });
  return { baseId, name, report };
}

/** IDs that settings name before the things themselves arrive. */
function knowSettings(db: Database, parcel: Parcel, renewal: Renewal, people: ArrivingPeople, baseId: Id<'base'>): void {
  if (parcel.from.id !== null && /^app[A-Za-z0-9]{14}$/.test(parcel.from.id)) renewal.know('base', parcel.from.id as Id<'base'>, baseId);
  for (const table of parcel.tables) for (const view of table.views) renewal.know('view', view.id);
  for (const one of parcel.automations) renewal.know('automation', one.id);
  for (const one of parcel.interfaces) { renewal.know('interface', one.id); for (const page of one.pages) renewal.know('page', page.id); }
  const settings = JSON.stringify([parcel.tables, parcel.automations, parcel.interfaces, parcel.extensionPlaces ?? []]);
  renewal.wantRecordsIn(settings);
  for (const [step] of settings.matchAll(/(?<![A-Za-z0-9])stp[A-Za-z0-9]{14}(?![A-Za-z0-9])/g)) renewal.know('step', step as Id<'step'>);
  inTransaction(db, () => { people.findIn(settings); });
}

/** All results once, now that every record and link is there. */
async function workOut(store: RecordStore, baseId: Id<'base'>, { schema }: Structure, progress: Progress): Promise<void> {
  progress.begin('results');
  for (const id of schema.tables.keys()) { progress.check(); await store.memory.ready(id); }
  await calculateAll(store, baseId, (records) => { progress.total = records; }, (records) => { progress.check(); progress.add(records); });
}

/** From here on everybody who has a role sees it. All or nothing. */
function open(db: Database, request: UnpackRequest, { baseId, name, renewal, report, now, progress }: { baseId: Id<'base'>; name: string; renewal: Renewal; report: ArrivalReport; now: string; progress: Progress }): void {
  progress.check();
  inTransaction(db, () => {
    if (!prepared(db, 'SELECT 1 FROM workspaces WHERE id = ? AND deleted_at IS NULL').get(request.workspaceId)) throw new MoveEnded('changed');
    prepared(db, 'INSERT INTO arrival_reports (base_id, report) VALUES (?, ?)').run(baseId, JSON.stringify(report));
    prepared(db, "INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_by, created_at) VALUES (?, 'user', ?, 'base', ?, 'owner', ?, ?)")
      .run(newId('grant'), request.userId, baseId, request.userId, now);
    prepared(db, 'UPDATE bases SET arriving = 0, deleted_at = NULL, position = ? WHERE id = ?').run(nextPosition(db, 'bases', request.workspaceId), baseId);
    request.opening(baseId, name, renewal);
  });
}
