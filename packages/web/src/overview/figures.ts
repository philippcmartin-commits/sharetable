import { list, locale, t, tCount } from '@toastable/shared';
import type { Id, OverviewActivity, OverviewActor, OverviewAnswer, OverviewBase, OverviewWorkspace } from '@toastable/shared';

/** What isn't counted yet, or was left out. */
export const UNKNOWN = '…';
export const numberText = (value: number): string => new Intl.NumberFormat(locale()).format(value);
export const changesText = (count: number): string => tCount(count, '{count} change', '{count} changes');
export const recordsText = (count: number): string => tCount(count, '{count} record', '{count} records');
export const tablesText = (count: number): string => tCount(count, '{count} table', '{count} tables');

export type SortKey = 'name' | 'records' | 'data' | 'files' | 'change';
export const SORTS: readonly (readonly [SortKey, string])[] = [['name', t('Name')], ['records', t('Records')], ['data', t('Data')], ['files', t('Files')], ['change', t('Last change')]];
export interface Sorting { by: SortKey; isDown: boolean }
/** Whoever sorts by a number wants the largest first, and a name from A. */
export const startsDown = (by: SortKey): boolean => by !== 'name';
export const sortedBy = (now: Sorting, by: SortKey): Sorting => ({ by, isDown: now.by === by ? !now.isDown : startsDown(by) });

export interface BaseIn { base: OverviewBase; workspace: Pick<OverviewWorkspace, 'id' | 'name'> }
export const basesIn = (workspaces: readonly OverviewWorkspace[]): BaseIn[] => workspaces.flatMap(({ id, name, bases }) => bases.map((base) => ({ base, workspace: { id, name } })));
/** `null`: all workspaces. */
export const only = (workspaces: readonly OverviewWorkspace[], id: Id<'workspace'> | null): readonly OverviewWorkspace[] => (id === null ? workspaces : workspaces.filter((one) => one.id === id));

const names = new Intl.Collator(locale(), { numeric: true, sensitivity: 'base' });
const VALUES: Readonly<Record<Exclude<SortKey, 'name'>, (base: OverviewBase) => number | null>> = {
  records: ({ content }) => content?.records ?? null, data: ({ content }) => content?.dataBytes ?? null, files: ({ content }) => content?.fileBytes ?? null,
  change: ({ lastChange }) => (lastChange ? Date.parse(lastChange.at) : null),
};
/** What has no value stands at the end in both directions. Of equals, the name decides. */
export function sorted(bases: readonly BaseIn[], { by, isDown }: Sorting): BaseIn[] {
  const byName = (a: BaseIn, b: BaseIn): number => names.compare(a.base.name, b.base.name);
  if (by === 'name') return bases.toSorted((a, b) => (isDown ? byName(b, a) : byName(a, b)));
  return bases.toSorted((a, b) => {
    const [x, y] = [VALUES[by](a.base), VALUES[by](b.base)];
    if (x === null || y === null) return Number(x === null) - Number(y === null) || byName(a, b);
    return (isDown ? y - x : x - y) || byName(a, b);
  });
}
/** Tables with the most data first. While they are being counted, in the order of the base. */
export const largestFirst = (tables: OverviewBase['tables']): OverviewBase['tables'] =>
  tables.toSorted((a, b) => (a.content && b.content ? b.content.dataBytes + b.content.fileBytes - a.content.dataBytes - a.content.fileBytes : 0));

/** null as soon as one of them isn't known: a sum that grows while one looks at it would be wrong for as long. */
export function sumOf<T>(all: readonly T[], value: (one: T) => number | null | undefined): number | null {
  let total = 0;
  for (const one of all) {
    const found = value(one);
    if (found === null || found === undefined) return null;
    total += found;
  }
  return total;
}
export const changesOf = (activity: OverviewActivity | null): number | null => (activity ? sumOf(activity.changesPerDay, (count) => count) : null);

const NOBODY: Readonly<Record<OverviewActor['via'], string>> = { app: t('Someone'), api: t('The API'), ai: t('An AI'), form: t('A form'), link: t('People with a link'), import: t('An import'),
  automation: t('Automations'), sync: t('Syncs'), system: 'Toastable', clock: 'Toastable' };
export const actorName = ({ user, via }: OverviewActor): string => user?.name ?? NOBODY[via];
interface Busy { key: string; name: string; changes: number; bases: string[] }
/** Who changed something in the last days in any of the bases, whoever changed most first. `bases` in the same order. */
export function busiest(bases: readonly OverviewBase[]): Busy[] {
  const found = new Map<string, { name: string; changes: number; bases: { name: string; changes: number }[] }>();
  for (const { name, activity } of bases) for (const person of activity?.people ?? []) {
    const key = person.user?.id ?? person.via;
    const known = found.get(key) ?? { name: actorName(person), changes: 0, bases: [] };
    known.changes += person.changes;
    known.bases.push({ name, changes: person.changes });
    found.set(key, known);
  }
  return [...found].map(([key, one]) => ({ key, name: one.name, changes: one.changes, bases: one.bases.toSorted((a, b) => b.changes - a.changes).map(({ name }) => name) }))
    .toSorted((a, b) => b.changes - a.changes || names.compare(a.name, b.name));
}

/** The days of the numbers in `changesPerDay`, written as days: the last one is `today`. */
export function daysUntil(today: string, count: number): string[] {
  const last = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: count }, (_, index) => new Date(last - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10));
}
export const dayText = (day: string): string => new Date(`${day}T00:00:00Z`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** What the picture shows, for whoever can't see it. */
export function daysText({ changesPerDay, today }: OverviewActivity): string {
  const most = Math.max(0, ...changesPerDay);
  const count = changesPerDay.length;
  if (most === 0) return tCount(count, 'No changes in the last {count} day', 'No changes in the last {count} days');
  const day = daysUntil(today, count)[changesPerDay.indexOf(most)] ?? today;
  const changes = changesText(changesPerDay.reduce((sum, one) => sum + one, 0));
  return tCount(count, '{changes} in the last {count} day, most on {day} with {most}', '{changes} in the last {count} days, most on {day} with {most}', { changes, day: dayText(day), most });
}
/** From which time the numbers are, said once for the whole page. */
export function spanText({ changes, runs }: OverviewAnswer['days']): string {
  if (changes === runs) return tCount(changes, 'Changes, comments and runs: the last {count} day.', 'Changes, comments and runs: the last {count} days.');
  return [
    tCount(changes, 'Changes and comments: the last {count} day.', 'Changes and comments: the last {count} days.'),
    tCount(runs, 'Runs of automations: the last {count} day.', 'Runs of automations: the last {count} days.'), t('The server keeps them no longer.'),
  ].join(' ');
}
export const trashText = ({ content, trashedTables }: Pick<OverviewBase, 'content' | 'trashedTables'>): string =>
  list([content ? recordsText(content.trashed) : UNKNOWN, ...(trashedTables ? [tablesText(trashedTables.tables)] : [])]);
