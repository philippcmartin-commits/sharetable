import { dayOfOperand, daysOfRange, fieldsInFilter, leavesOf } from '@toastable/shared';
import type { Actor, DateOperand, DateRange, Field, FilterGroup, Id } from '@toastable/shared';
import type { Gate } from '../data/gate.ts';
import type { Reading } from '../data/memory/stage.ts';
import { linkRules, tablesBehind } from '../data/query/eyes.ts';
import { readableFields } from '../data/query/fieldNames.ts';
import type { OpenPart } from './watch.ts';

export interface Rights {
  /** Who looks: the person, or the one they view as. */ who: string;
  /**
   * What decides which records and fields of the watched tables this person gets, as text. While it stays the same, they see the same records
   * unless something is saved in them. So a changed role is noticed at the next message, also if nobody called `accessChanged`.
   */
  text: string;
  /** Tables whose values this person sees in the watched tables, or whose values their rules read. */ tables: ReadonlySet<Id<'table'>>;
}
type TableId = Id<'table'>;

/** The same for all doors of a watch. `gate`: of this person through the base. */
export function rightsThrough(actor: Extract<Actor, { kind: 'user' }>, gate: Gate, stage: Reading | null, parts: readonly OpenPart[]): Rights {
  const { who } = rightsOf(actor, gate, stage, []);
  const each = parts.map(({ part, gate: own }) => rightsOf(actor, own, stage, part.tableIds));
  return { who, text: JSON.stringify(each.map(({ text }) => text)), tables: new Set(each.flatMap(({ tables }) => [...tables])) };
}
function rightsOf(actor: Extract<Actor, { kind: 'user' }>, gate: Gate, stage: Reading | null, watched: Iterable<TableId>): Rights {
  const who = JSON.stringify([actor.viewingAs ?? null, gate.userId]);
  const tables = new Set<TableId>();
  const fields = new Set<Id<'field'>>();
  const filters: FilterGroup[] = [];
  /** What the rules read, on its own: a column that shows the same field leads to fewer tables. */ const forRules = new Set<TableId>();
  const ruleFields = new Set<Id<'field'>>();
  const perTable = [...watched].map((id) => {
    const table = stage?.schema.tables.get(id);
    const access = gate.table(id);
    // Nothing about a table that is closed, not even that it is gone.
    if (!stage || !table || !access.permissions.has('record.read')) return [id];
    const columns = readableFields(table, access);
    const links = linkRules(stage.schema, gate, columns);
    tables.add(id);
    for (const [linked, sight] of links) if (sight) tables.add(linked);
    for (const field of columns) tablesBehind(stage.schema, field, new Set(), fields);
    filters.push(...access.recordFilters ?? [], ...(access.doorFilter ? [access.doorFilter] : []), ...(access.doorShowing?.flatMap(({ filter }) => filter ?? []) ?? []), ...links.flatMap(([, sight]) => sight?.recordFilters ?? []));
    return [id, [...access.permissions], columns.map((field) => [field.id, access.fields.get(field.id)]), access.recordFilters, access.doorFilter, links, access.doorSort, access.withoutComments, access.doorShowing,
      access.doorActs ? [...access.doorActs.writes, access.doorActs.deletes] : null];
  });
  for (const id of filters.flatMap((filter) => [...fieldsInFilter(filter)])) {
    const field = stage?.schema.fields.get(id);
    // A rule reads full values, so every table behind its fields counts.
    if (field) tablesBehind(stage!.schema, field, forRules, ruleFields); else ruleFields.add(id);
  }
  for (const id of forRules) tables.add(id);
  // A rule on a link compares names, also of a table this person can't open, so they can't learn otherwise that another field gives them.
  const naming = [...forRules].sort().map((id) => stage?.schema.tables.get(id)?.primaryFieldId ?? null);
  const shapes = [...new Set([...fields, ...ruleFields])].sort().map((id) => shapeOf(id, stage?.schema.fields.get(id)));
  const text = JSON.stringify([perTable, shapes, naming, stage ? relativeDays(filters, stage.nowMs) : []]);
  return { who, tables, text: text.includes('"usersInMyGroups"') ? text + JSON.stringify([...gate.usersInMyGroups].sort()) : text };
}

/** A rule on a field that was deleted matches nothing. A lookup shows nothing without its target. */
const shapeOf = (id: Id<'field'>, field: Field | undefined): unknown[] => [id, field?.type ?? null, field?.type === 'link' || field?.type === 'lookup' ? field.options : null];

/** The days that "today" or "past week" mean now. With the next day these rules show other records, although nobody changed anything. */
function relativeDays(filters: readonly FilterGroup[], nowMs: number): unknown[] {
  return filters.flatMap((filter) => leavesOf(filter)).flatMap(({ operator, value }) => {
    if (typeof value !== 'object' || value === null || !('mode' in value) || value.mode === 'exactDate') return [];
    return [operator === 'isWithin' ? daysOfRange(value as DateRange, nowMs) : dayOfOperand(value as DateOperand, nowMs)];
  });
}
