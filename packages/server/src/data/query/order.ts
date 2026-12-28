import { finderFor } from '@sharetable/shared';
import type { Field, Id, StoredCell, StoredRecord } from '@sharetable/shared';
import { behaviourOf, isEmptyCell } from '../cells/context.ts';
import { compareKeys, sortKey } from '../cells/compare.ts';
import type { SortKey } from '../cells/compare.ts';

import { compileFilter } from '../filter/compile.ts';
import type { Matcher } from '../filter/compile.ts';
import type { Eyes } from './eyes.ts';
import type { Plan } from './plan.ts';
import { sortInTurns } from './turns.ts';
import type { Breaks } from './turns.ts';

/**
 * All records of the plan, in order. Records that are equal in every sort, and all without a sort, follow their number.
 * Works in turns, so a record may change meanwhile. Whoever sends one checks it again.
 */
export const orderedIds = async (eyes: Eyes, plan: Plan, turns: Breaks): Promise<Id<'record'>[]> => (await orderOf(eyes, plan, [], turns)).map(({ id }) => id);

/** A record in its place, with what groups and summaries need. All from the same moment, although the work has breaks. */
export interface Placed { id: Id<'record'>; /** Of the groups, one per level, with what tells one group from the next. */ cells: StoredCell[]; marks: string[]; /** Of the fields in `read`. */ values: StoredCell[] }
/** `outside`: takes these records too if the person sees them, and is told which ones filter and search would leave out. */
export async function orderOf(eyes: Eyes, plan: Plan, read: readonly Field[], turns: Breaks, outside?: Map<Id<'record'>, boolean>): Promise<Placed[]> {
  const tests = plan.filters.map((filter) => compileFilter(filter, eyes.context));
  if (plan.search) tests.push(compileSearch(eyes, plan));
  const sorts = plan.sort.map(({ field, direction }) => ({ keyOf: sortKey(field, eyes.context), field, turned: direction === 'desc' ? -1 : 1, keys: [] as SortKey[] }));
  const groups = sorts.slice(0, plan.groups);
  const placed: Placed[] = [];
  const found: StoredRecord[] = [];
  for (const record of [...eyes.stage.records(plan.table.id)]) {
    // Hidden rows go first, so nothing the person chose ever looks at them.
    const isSeen = eyes.row(record);
    const fits = isSeen && tests.every((test) => test(record));
    if (isSeen && outside?.has(record.id)) outside.set(record.id, !fits);
    if (fits || outside?.get(record.id)) {
      found.push(record);
      for (const { keys, keyOf, field } of sorts) keys.push(keyOf(eyes.see(record, field)));
      const cells = groups.map(({ field }) => eyes.see(record, field));
      placed.push({ id: record.id, cells, marks: cells.map(groupMark), values: read.map((field) => eyes.see(record, field)) });
    }
    // After each one: a single record can have long texts, and the filter many conditions.
    if (turns.due()) await turns.next();
  }
  // Places in `found` are sorted, not the records: keys of one field side by side are read much faster.
  const numbers = found.map((record) => record.number);
  const sorted = await sortInTurns([...found.keys()], (a, b) => {
    for (const [level, { keys, turned }] of sorts.entries()) {
      const order = compareKeys(keys[a] ?? null, keys[b] ?? null);
      if (order !== 0) return order * turned;
      // Different values can sort alike, such as "a" and "A". In a group they must not be mixed.
      if (level >= plan.groups) continue;
      const [one, other] = [placed[a]?.marks[level] ?? '', placed[b]?.marks[level] ?? ''];
      if (one !== other) return one < other ? -1 : 1;
    }
    return (numbers[a] ?? 0) - (numbers[b] ?? 0);
  }, turns);
  return sorted.flatMap((place) => placed[place] ?? []);
}
/** Records with the same mark are in one group. For a lookup the values count, not where they come from. */
const groupMark = (cell: StoredCell): string =>
  (isEmptyCell(cell) || cell === false ? '' : JSON.stringify(Array.isArray(cell) ? cell.map((item) => (typeof item === 'object' && 'recordId' in item ? item.value : item)) : cell));

/** The text in at least one of the fields, as the person sees it there. */
function compileSearch(eyes: Eyes, { columns: fields, search: text, place }: Plan): Matcher {
  const parts = fields.flatMap((field) => { const find = finderFor(field, text, place, eyes.context); return find ? [{ field, find, isText: behaviourOf(field, eyes.context) === 'text' }] : []; });
  return (record) => parts.some(({ field, find, isText }) => {
    const cell = eyes.see(record, field);
    return isText && typeof cell === 'string' ? cell.toLowerCase().includes(text) : find(cell);
  });
}
