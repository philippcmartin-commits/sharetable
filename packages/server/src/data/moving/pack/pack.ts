import { snapshotSchema } from '@toastable/shared';
import type { Id, Parcel } from '@toastable/shared';
import type { Database } from '../../../db/open.ts';
import { prepared } from '../../memory/statements.ts';
import { Leftovers } from '../parcel/left.ts';
import { BrokenParcel } from '../parcel/source.ts';
import type { ParcelTarget } from '../parcel/source.ts';
import { MoveEnded } from '../progress.ts';
import type { Progress } from '../progress.ts';
import { describeBase } from './describe.ts';
import { recordLines } from './records.ts';
import type { Named } from './records.ts';
import { StillBase, comparableFields } from './still.ts';

interface Packing {
  db: Database; baseId: Id<'base'>; target: ParcelTarget; progress: Progress; nowMs: number;
  /** Tables in the trash that go along, for the last snapshot before they are deleted for good. */ fromTrash?: readonly Id<'table'>[]; /** Without: tables that are empty. */ withRecords?: boolean;
  /** While the base stands still, before anything is written. For what doesn't belong into a parcel. */ alongside?: (still: StillBase) => Promise<void>;
}
export interface Packed { parcel: Parcel; records: number; files: Named['files'] }

/** Writes one base as it is at this moment into a parcel, in slices, so that nobody has to wait for it. */
export async function packBase({ db, baseId, target, progress, nowMs, fromTrash = [], withRecords = true, alongside }: Packing): Promise<Packed> {
  progress.begin('reading');
  const still = StillBase.open(db, baseId, fromTrash);
  if (!still) throw new MoveEnded('changed');
  try {
    progress.total = !withRecords ? 0 : Number(prepared(still.db, 'SELECT count(*) AS n FROM records r JOIN tables t ON t.id = r.table_id WHERE t.base_id = ? AND r.deleted_at IS NULL').get(baseId)?.['n']);
    await alongside?.(still);
    const [left, comparable, named] = [new Leftovers(), comparableFields(still.schema), { people: new Set(), files: new Map() } as Named];
    const records = new Map<Id<'table'>, number>();
    for (const table of withRecords ? still.schema.tables.values() : []) {
      const own = new Set(table.fields.filter((field) => comparable.has(field.id)).map((field) => field.id));
      const counted = (count: number): void => { records.set(table.id, (records.get(table.id) ?? 0) + count); };
      await target.records(table.id, recordLines(still, table, { comparable: own, named, left, progress, counted }));
    }
    const parcel = describeBase(still, { readAt: new Date(nowMs).toISOString(), comparable, records, withRecords, people: named.people, left });
    // Better no snapshot than one that can't be restored, for example of a table with more fields than a parcel can have.
    const checked = snapshotSchema.safeParse(parcel);
    // no text
    if (!checked.success) throw new BrokenParcel(`This base does not fit into a parcel: ${checked.error.issues[0]?.path.join('.') ?? ''} ${checked.error.issues[0]?.message ?? ''}`);
    for (const { file } of parcel.pictures ?? []) named.files.set(file.path, file);
    for (const file of named.files.values()) { progress.check(); await target.file(file, file.path); }
    await target.describe(parcel);
    return { parcel, records: [...records.values()].reduce((sum, one) => sum + one, 0), files: named.files };
  } finally { still.close(); }
}
