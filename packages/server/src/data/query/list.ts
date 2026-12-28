import { LIST_LIMITS } from '@sharetable/shared';
import type { BodyOf, Id, ListAnswer, ListHead, StoredRecord, SummaryValue } from '@sharetable/shared';
import { readCell } from '../cells/read.ts';
import { compileFilter } from '../filter/compile.ts';
import type { Gate } from '../gate.ts';
import type { Reading } from '../memory/stage.ts';
import { apiRecord } from './answer.ts';
import { commentCounts } from './commentCounts.ts';
import { Eyes } from './eyes.ts';
import { fieldFinder, readableFields } from './fieldNames.ts';
import { describeGroups, groupStarts } from './groups.ts';
import { moment } from './moment.ts';
import { orderOf } from './order.ts';
import { planOf, readableTable } from './plan.ts';
import type { Plan } from './plan.ts';
import type { Reads } from './read.ts';
import { needFittingSummary, summarise } from './summaries.ts';
import type { AskedSummary } from './summaries.ts';
import { questionTurns } from './turns.ts';

type ListInput = BodyOf<'listRecords'>;
interface Opened { key: string; ids: Id<'record'>[]; head: Omit<ListHead, 'list'> }

/**
 * Any stretch of a list (decision 011). Opening works out order, groups and summaries once; every answer checks each record again.
 * A place never moves while the list is the same one, so a screen can ask for places far apart.
 */
export async function listRecords({ store, cursors, budget }: Reads, gate: Gate, tableId: Id<'table'>, input: ListInput): Promise<ListAnswer> {
  budget.mustAllow(gate, tableId, 1);
  const readAt = moment();
  const asked = { ...input, keepGroups: true };
  const opened = input.list === undefined ? await open(store, gate, tableId, asked) : null;
  return store.read(tableId, (stage) => {
    const plan = planOf(stage, gate, tableId, asked);
    const ids = opened ? opened.ids : cursors.list(input.list ?? '', gate, plan.key);
    const near = opened && input.near ? ids.indexOf(input.near.id) : -1;
    const start = near >= 0 ? Math.max(0, near - (input.near?.lead ?? 0)) : input.start;
    const eyes = new Eyes(stage, gate);
    const places = ids.slice(start, start + Math.min(input.size, budget.pageSize(gate, tableId, LIST_LIMITS.window)));
    const found = places.map((id) => { const record = stage.record(tableId, id); return record && eyes.row(record) ? record : null; });
    budget.take(gate, tableId, found.filter((record) => record !== null).length);
    if (opened && input.replaces !== undefined) cursors.forget(input.replaces, gate);
    const head = opened && { ...opened.head, list: cursors.keep(gate, opened.key, ids) };
    const comments = gate.table(tableId).withoutComments ? new Map<Id<'record'>, number>() : commentCounts(stage.db, found.flatMap((record) => record?.id ?? []));
    return {
      head, start, records: found.map((record) => record && apiRecord(eyes, record, plan.columns, false)), colors: colorsOf(eyes, plan, found), readAt,
      ...(comments.size > 0 ? { comments: Object.fromEntries(comments) } : {}),
    };
  });
}

/** With the eyes of the person, like every filter that someone chose. */
function colorsOf(eyes: Eyes, plan: Plan, records: readonly (StoredRecord | null)[]): (number | null)[] {
  const rules = plan.colors.map((filter) => (filter.items.length > 0 ? compileFilter(filter, eyes.context) : () => false));
  if (rules.length === 0) return [];
  return records.map((record) => { const at = record ? rules.findIndex((matches) => matches(record)) : -1; return at < 0 ? null : at; });
}

async function open(store: Reads['store'], gate: Gate, tableId: Id<'table'>, input: ListInput): Promise<Opened> {
  const { stage, release } = store.look(tableId);
  try {
    const plan = planOf(stage, gate, tableId, input);
    const eyes = new Eyes(stage, gate);
    const asked = summariesIn(stage, gate, tableId, input);
    const turns = questionTurns(gate.actor);
    const kept = new Map((input.keep ?? []).map((id) => [id, false]));
    const placed = await orderOf(eyes, plan, asked.map(({ field }) => field), turns, kept);
    const outside = [...kept].flatMap(([id, isOutside]) => (isOutside ? [id] : []));
    const summaries = async (from: number, to: number): Promise<SummaryValue[]> => {
      const found: SummaryValue[] = [];
      for (const [index, one] of asked.entries()) {
        found.push(summarise(one, (place) => placed[place]?.values[index] ?? null, from, to));
        if (turns.due()) await turns.next();
      }
      return found;
    };
    const fields = shownGroups(stage, gate, plan);
    const starts = groupStarts(placed, fields.length);
    // The groups come from fields of this record's table, and a group by files has no address to open them.
    const groups = starts && await describeGroups(starts, fields, { value: (field, cell) => readCell(field, cell, eyes.context, () => ''), summaries }, turns);
    return { key: plan.key, ids: placed.map(({ id }) => id), head: { count: placed.length, groups, summaries: await summaries(0, placed.length), ...(outside.length > 0 ? { outside } : {}) } };
  } finally { release(); }
}

/** A view that "may reveal" can group by a field this person can't read. Then its values, and all groups inside, are not told. */
function shownGroups(stage: Reading, gate: Gate, plan: Plan): Plan['columns'] {
  const { table, access } = readableTable(stage, gate, plan.table.id);
  const readable = new Set(readableFields(table, access));
  const fields = plan.sort.slice(0, plan.groups).map(({ field }) => field);
  const end = fields.findIndex((field) => !readable.has(field));
  return end < 0 ? fields : fields.slice(0, end);
}
function summariesIn(stage: Reading, gate: Gate, tableId: Id<'table'>, input: ListInput): AskedSummary[] {
  const { table, access } = readableTable(stage, gate, tableId);
  const find = fieldFinder(table, access);
  return input.summaries.map(({ field, kind }, index) => {
    const one = { field: find(field, ['summaries', index, 'field']), kind };
    needFittingSummary(one, stage.context, ['summaries', index, 'kind']);
    return one;
  });
}
