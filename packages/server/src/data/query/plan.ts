import { createHash } from 'node:crypto';
import { AppError, fieldsInFilter, isGroup, operandProblemForField } from '@sharetable/shared';
import type { BodyOf, Field, FieldShape, FilterGroup, Id, TableAccess } from '@sharetable/shared';
import { shownField } from '../cells/context.ts';
import type { Gate } from '../gate.ts';
import type { BaseSchema, TableSchema } from '../memory/schema.ts';
import type { Reading } from '../memory/stage.ts';
import { unknownTable } from '../records/request.ts';
import type { Path } from '../records/values.ts';
import { linkRules, rowRules } from './eyes.ts';
import { fieldFinder, readableFields } from './fieldNames.ts';
import type { FindField } from './fieldNames.ts';
import { readView } from './view.ts';
import type { ViewPart } from './view.ts';

export type QueryInput = BodyOf<'queryRecords'>;
type PlanInput = Pick<QueryInput, 'viewId' | 'filter' | 'search' | 'sort' | 'fields'> & Partial<Pick<BodyOf<'listRecords'>, 'group' | 'colors' | 'place'>> & { /** An own sort leaves the groups of the view. */ keepGroups?: boolean };
interface Sort { field: Field; direction: 'asc' | 'desc' }
/** A query with all names, the view and the rights worked in. */
export interface Plan {
  table: TableSchema;
  /** All of them must match. */ filters: FilterGroup[];
  /** Groups first. */ sort: Sort[];
  /** So many of the sorts are groups. */ groups: number;
  /** Which records get which colour. Not part of the key, because it moves nothing. */ colors: FilterGroup[];
  /** In lower case. */ search: string; /** Language and country of whoever searches, if the search is to find numbers and dates as they are shown there. */ place: string | undefined;
  /** Fields of the answer. The search looks in the same ones, so a match can always be seen. */ columns: Field[];
  /** Same key: same records in the same order, as far as request, view and rules decide it. */ key: string;
}

/** Out of reach, or without reading: answers like a table that does not exist. */
export function readableTable(stage: Reading, gate: Gate, tableId: Id<'table'>): { table: TableSchema; access: TableAccess } {
  const table = stage.schema.tables.get(tableId);
  const access = gate.table(tableId);
  if (!table || !access.permissions.has('record.read')) throw unknownTable();
  return { table, access };
}

export function planOf(stage: Reading, gate: Gate, tableId: Id<'table'>, input: PlanInput): Plan {
  const { schema } = stage;
  const { table, access } = readableTable(stage, gate, tableId);
  const find = fieldFinder(table, access);
  const view = input.viewId ? readView(stage, gate, table, access, input.viewId) : null;
  const own = input.filter ? withIds(schema, find, input.filter, ['filter']) : null;
  const filters = [view?.filter, own].filter((filter) => filter !== null && filter !== undefined);
  const named = (list: NonNullable<QueryInput['sort']>, name: string): Sort[] => list.map(({ field, direction }, index) => ({ field: find(field, [name, index, 'field']), direction }));
  const stored = (list: Readonly<ViewPart['sort']>): Sort[] => list.flatMap(({ fieldId, direction }) => { const field = schema.fields.get(fieldId); return field ? [{ field, direction }] : []; });
  // For a plain query an own sort replaces the groups of the view, too.
  const group = input.group ? named(input.group, 'group') : input.sort && !input.keepGroups ? [] : stored(view?.sort.slice(0, view.groups) ?? []);
  const sort = [...group, ...input.sort ? named(input.sort, 'sort') : stored(view?.sort.slice(view.groups) ?? access.doorSort ?? [])];
  const readable = readableFields(table, access);
  const columns = input.fields ? [...new Set(input.fields.map((key, index) => find(key, ['fields', index])))] : view?.columns.filter((field) => readable.includes(field)) ?? readable;
  const colors = input.colors?.map((filter, index) => withIds(schema, find, filter, ['colors', index])) ?? view?.colors ?? [];
  const search = input.search?.trim().toLowerCase() ?? '';
  const place = search ? input.place : undefined;
  const searched = search ? columns : [];
  const used = [...filters.flatMap((filter) => [...fieldsInFilter(filter)].flatMap((id) => schema.fields.get(id) ?? [])), ...sort.map((one) => one.field), ...searched];
  const key = JSON.stringify([tableId, filters, group.length, sort.map(({ field, direction }) => [field.id, direction]), search, place, searched.map((field) => field.id), rowRules(access), linkRules(schema, gate, used)]);
  return { table, filters, sort, groups: group.length, colors, search, place, columns, key: createHash('sha256').update(key).digest('base64') };
}

type NamedFilter = NonNullable<QueryInput['filter']>;
function withIds(schema: BaseSchema, find: FindField, group: NamedFilter, path: Path): FilterGroup {
  return {
    match: group.match, items: group.items.map((item, index) => {
      const here = [...path, 'items', index];
      if (isGroup(item)) return withIds(schema, find, item, here);
      const field = find(item.field, [...here, 'field']);
      const problem = operandProblemForField(shapeOf(schema, field), item.operator, item.value);
      if (problem) throw new AppError('invalidRequest', problem, { path: here });
      return { fieldId: field.id, operator: item.operator, value: item.value };
    }),
  };
}
/** What the checks of a condition need to know about a field. */
export function shapeOf(schema: BaseSchema, field: Field): FieldShape {
  const target = field.type === 'lookup' ? shownField(field, { field: (id) => schema.fields.get(id) }) : undefined;
  return { type: field.type, options: field.options, ...(target ? { target } : {}) };
}
