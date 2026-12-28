import { LIST_LIMITS } from '@sharetable/shared';
import type { Field, ListGroup, StoredCell, SummaryValue } from '@sharetable/shared';
import type { Placed } from './order.ts';
import type { Turns } from './turns.ts';

interface GroupStart { level: number; start: number; count: number; cell: StoredCell }
/**
 * Where groups begin in a list that is sorted by them, a group before those inside of it. null: more than anyone could look at.
 * `levels`: only the first ones; a level that the person can't read ends the groups there.
 */
export function groupStarts(placed: readonly Placed[], levels: number): GroupStart[] | null {
  const groups: GroupStart[] = [];
  const open: { mark: string; group: GroupStart }[] = [];
  for (const [place, { cells, marks }] of placed.entries()) {
    for (let level = 0; level < levels; level += 1) {
      const mark = marks[level] ?? '';
      if (open[level]?.mark === mark) continue;
      const group = { level, start: place, count: 0, cell: cells[level] ?? null };
      groups.push(group);
      if (groups.length > LIST_LIMITS.groups) return null;
      open.length = level;
      open[level] = { mark, group };
    }
    for (const { group } of open) group.count += 1;
  }
  return groups;
}

interface Reading { value(field: Field, cell: StoredCell): ListGroup['value']; summaries(from: number, to: number): Promise<SummaryValue[]> }
export async function describeGroups(starts: readonly GroupStart[], fields: readonly Field[], { value, summaries }: Reading, turns: Turns): Promise<ListGroup[]> {
  const groups: ListGroup[] = [];
  for (const { level, start, count, cell } of starts) {
    const field = fields[level];
    if (!field) continue;
    groups.push({ level, start, count, value: value(field, cell), summaries: await summaries(start, start + count) });
    if (turns.due()) await turns.next();
  }
  return groups;
}
