import type { Id, NamedUser, OverviewActivity, OverviewActor, OverviewBase, OverviewContent } from '@sharetable/shared';
import { addToDay } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { dayOf } from '../../time/zones.ts';
import { prepared } from '../memory/statements.ts';
import type { Changer, TableActivity } from './activity.ts';
import type { Counted } from './counts.ts';
import type { LivePlace } from './places.ts';

/** How long "who changed something" looks back. The history is kept for at least so long. */
const PEOPLE_DAYS = 7;
interface Asked { counted: Counted; nowMs: number; /** How many days of changes are shown. */ days: number; /** Of a table in the trash: whether the person sees everything in it. */ seesTrashed: (id: Id<'table'>) => boolean }
interface TableRow { id: Id<'table'>; name: string; isTrashed: boolean }

const tablesOf = (db: Database, baseId: Id<'base'>): TableRow[] => prepared(db, 'SELECT id, name, deleted_at IS NOT NULL AS trashed FROM tables WHERE base_id = ? ORDER BY position, id').all(baseId)
  .map((row) => ({ id: row['id'] as Id<'table'>, name: String(row['name']), isTrashed: row['trashed'] === 1 }));

export const together = (parts: readonly OverviewContent[]): OverviewContent => {
  const sum = (of: (one: OverviewContent) => number): number => parts.reduce((total, one) => total + of(one), 0);
  return { records: sum((one) => one.records), trashed: sum((one) => one.trashed), dataBytes: sum((one) => one.dataBytes), files: sum((one) => one.files), fileBytes: sum((one) => one.fileBytes) };
};
/** null: at least one of the tables wasn't there yet when it was counted. */
function contentOf({ content }: Counted, { id, isTrashed }: TableRow): OverviewContent | null {
  const found = content?.tables.get(id);
  if (!found) return null;
  const { records, trashed, dataBytes, files, fileBytes } = found;
  return { ...(isTrashed ? { records: 0, trashed: records + trashed } : { records, trashed }), dataBytes, files, fileBytes };
}
const allOf = (contents: readonly (OverviewContent | null)[]): OverviewContent | null => (contents.includes(null) ? null : together(contents.filter((one) => one !== null)));
/** What lies in a base, for the totals of the server. */
export function sumOf(db: Database, counted: Counted, baseId: Id<'base'>): OverviewContent | null {
  return counted.content && allOf(tablesOf(db, baseId).map((table) => contentOf(counted, table)));
}

/** A base for somebody who sees everything in it. Whoever calls this has checked that. */
export function describeForOverview(db: Database, { id, name, timeZone }: LivePlace, asked: Asked): OverviewBase {
  const { counted, nowMs, days, seesTrashed } = asked;
  const all = tablesOf(db, id).filter((table) => !table.isTrashed || seesTrashed(table.id));
  const [live, trashed] = [all.filter((table) => !table.isTrashed), all.filter((table) => table.isTrashed)];
  const contents = new Map(all.map((table) => [table.id, contentOf(counted, table)]));
  const contentsOf = (some: readonly TableRow[]): OverviewContent | null => counted.content && allOf(some.map((table) => contents.get(table.id) ?? null));
  const active = all.flatMap((table) => counted.activity?.tables.get(table.id) ?? []);
  // A record is saved with its event, so of two at the same moment the event says more.
  const moments = [...active.flatMap((table) => table.last ?? []), ...all.flatMap((table) => counted.content?.tables.get(table.id)?.last ?? [])];
  const last = moments.reduce<{ at: string; by: Changer | null } | null>((newest, one) => (newest && newest.at >= one.at ? newest : one), null);
  return {
    id, name, tables: live.map((table) => ({ id: table.id, name: table.name, content: contents.get(table.id) ?? null })),
    trashedTables: trashed.length > 0 ? { tables: trashed.length, content: contentsOf(trashed) } : null,
    content: contentsOf(all), people: counted.people.get(id) ?? null,
    interfaces: Number(prepared(db, 'SELECT count(*) AS total FROM interfaces WHERE base_id = ? AND deleted_at IS NULL').get(id)?.['total']),
    automations: Number(prepared(db, "SELECT count(*) AS total FROM automations WHERE base_id = ? AND deleted_at IS NULL AND state = 'on'").get(id)?.['total']),
    activity: counted.activity && activityOf(db, id, counted.activity.runs, active, lastDays(nowMs, timeZone, days)),
    lastChange: last && { at: last.at, ...actorOf(db, last.by) },
  };
}

function activityOf(db: Database, baseId: Id<'base'>, runs: NonNullable<Counted['activity']>['runs'], tables: readonly TableActivity[], days: readonly string[]): OverviewActivity {
  const on = (day: string) => tables.flatMap((table) => table.days.get(day) ?? []);
  const people = new Map<Changer, number>();
  for (const { by } of days.slice(-PEOPLE_DAYS).flatMap(on)) for (const [changer, changes] of by) people.set(changer, (people.get(changer) ?? 0) + changes);
  const ran = prepared(db, 'SELECT id FROM automations WHERE base_id = ? AND deleted_at IS NULL').all(baseId).flatMap((row) => runs.get(String(row['id'])) ?? []);
  return {
    today: days.at(-1) ?? '', changesPerDay: days.map((day) => on(day).reduce((total, { changes }) => total + changes, 0)), comments: days.flatMap(on).reduce((total, { comments }) => total + comments, 0),
    people: [...people].map(([changer, changes]) => ({ ...actorOf(db, changer), changes })).sort((a, b) => b.changes - a.changes),
    runs: ran.reduce((total, one) => total + one.runs, 0), failedRuns: ran.reduce((total, one) => total + one.failed, 0),
  };
}
/** The oldest first. */
function lastDays(nowMs: number, timeZone: string, count: number): string[] {
  const today = dayOf(nowMs, timeZone);
  return Array.from({ length: count }, (_, index) => addToDay(today, { days: index + 1 - count }));
}
const isPerson = (by: Changer): by is Id<'user'> => by.startsWith('usr');
/** `by` null: only the record says that it was changed, and not by whom. */
function actorOf(db: Database, by: Changer | null): OverviewActor {
  if (by === null || !isPerson(by)) return { user: null, via: by ?? 'system' };
  const name = prepared(db, 'SELECT name FROM users WHERE id = ?').get(by)?.['name'];
  return { user: name === undefined ? null : { id: by, name: String(name) } satisfies NamedUser, via: 'app' };
}
