import { DASHBOARD_MOST, isGroup } from '@sharetable/shared';
import type { DashboardItem, Field, FilterGroup, Id, ItemAnswer, StoredCell, StoredRecord } from '@sharetable/shared';
import { itemsOf } from '../cells/context.ts';
import type { CellContext } from '../cells/context.ts';
import { compileFilter } from '../filter/compile.ts';
import type { Reading } from '../memory/stage.ts';
import { Eyes } from '../query/eyes.ts';
import { moment } from '../query/moment.ts';
import { planOf } from '../query/plan.ts';
import type { QueryInput } from '../query/plan.ts';
import { questionTurns } from '../query/turns.ts';
import { missing } from '../structure/request.ts';
import type { PageRequest } from './building.ts';
import { isItemOpen } from './cut.ts';
import { axisOf, groupsOf } from './groups.ts';
import { readConfig, storedPage } from './stored.ts';
import { Tally } from './tally.ts';

interface Asked { interfaceId: Id<'interface'>; pageId: Id<'page'>; item: number; draft: boolean }
type Measured = Extract<DashboardItem, { kind: 'number' | 'chart' }>;

function itemAt({ store, baseId }: Pick<PageRequest, 'store' | 'baseId'>, { interfaceId, pageId, item: index, draft }: Asked): Measured {
  const stored = storedPage(store.db, interfaceId, pageId);
  const page = readConfig(draft ? stored.draft : stored.published);
  const item = page?.type === 'dashboard' ? page.items[index] : undefined;
  if ((item?.kind !== 'number' && item?.kind !== 'chart') || !store.memory.schema(baseId)?.tables.has(item.source.tableId)) throw missing();
  return item;
}
/** For getting it ready. Whether the person may read it, `readItem` finds out. */
export const tableOfItem = (request: Pick<PageRequest, 'store' | 'baseId'>, asked: Asked): Id<'table'> => itemAt(request, asked).source.tableId;

/**
 * One number or one chart of a dashboard, worked out from the settings of the page. The request only says which one, and what the reader
 * filters by; that can only use fields that are shown, as everywhere. The table has to be ready in memory.
 */
export async function readItem(request: PageRequest, { filter, ...place }: Asked & { /** What the reader has chosen. */ filter: FilterGroup | null }): Promise<ItemAnswer> {
  const { store } = request;
  const item = itemAt(request, place);
  const { tableId } = item.source;
  const gate = request.gateAt({ via: 'page', pageId: place.pageId, draft: place.draft, item: place.item });
  // Before anything is read: what changes from now on comes as a live message with a later time.
  const readAt = moment();
  const { stage, release } = store.look(tableId);
  try {
    if (!isItemOpen(item, gate.table(tableId), { field: (id) => stage.schema.fields.get(id) })) throw missing();
    const eyes = new Eyes(stage, gate);
    const plan = planOf(stage, gate, tableId, { sort: [], fields: [], ...(filter && filter.items.length > 0 ? { filter: named(filter) } : {}) });
    const tests = [(record: StoredRecord) => eyes.row(record), ...plan.filters.map((one) => compileFilter(one, eyes.context))];
    const found = async function* (): AsyncGenerator<StoredRecord> {
      const turns = questionTurns(gate.actor);
      for (const record of [...stage.records(tableId)]) {
        if (tests.every((test) => test(record))) yield record;
        if (turns.due()) await turns.next();
      }
    };
    return { ...await measured(item, stage, eyes, found()), readAt };
  } finally { release(); }
}
/** As the routes for records name fields. */
const named = (filter: FilterGroup): NonNullable<QueryInput['filter']> =>
  ({ match: filter.match, items: filter.items.map((item) => (isGroup(item) ? named(item) : { field: item.fieldId, operator: item.operator, value: item.value })) });

async function measured(item: Measured, { schema }: Reading, eyes: Eyes, records: AsyncIterable<StoredRecord>): Promise<ItemAnswer extends infer A ? A extends unknown ? Omit<A, 'readAt'> : never : never> {
  const { how, fieldId } = item.measure;
  const fieldOf = (id: Id<'field'> | null): Field | undefined => (id ? schema.fields.get(id) : undefined);
  const measure = fieldOf(fieldId);
  const valuesIn = (record: StoredRecord): (number | string)[] => (measure ? itemsOf(measure, eyes.see(record, measure)).filter((one) => typeof one !== 'boolean') : []);
  const total = new Tally();
  if (item.kind === 'number') {
    for await (const record of records) total.add(valuesIn(record));
    return { kind: 'number', value: total.measured(how), count: total.records };
  }
  const by = fieldOf(item.groupBy);
  const split = fieldOf(item.splitBy);
  if (!by) throw missing();
  // The zone of the base decides about days, also for a field that shows another one.
  const context: CellContext = eyes.context;
  const groupsIn = groupsOf(by, context, item.interval);
  const seriesIn = split ? groupsOf(split, context, null) : null;
  const groups = new Map<Key, Tally>();
  const series = new Map<Key, Tally>();
  const cells = new Map<Key, Map<Key, Tally>>();
  for await (const record of records) {
    const values = valuesIn(record);
    total.add([]);
    const see = (field: Field): StoredCell => eyes.see(record, field);
    const inSeries = split && seriesIn ? seriesIn(see(split)) : [];
    for (const one of inSeries) tallyIn(series, one).add(values);
    for (const group of groupsIn(see(by))) {
      tallyIn(groups, group).add(values);
      if (!split) continue;
      const row = cells.get(group) ?? new Map<Key, Tally>();
      cells.set(group, row);
      for (const one of inSeries) tallyIn(row, one).add(values);
    }
  }
  const across = axisOf(by, context, groups, { most: DASHBOARD_MOST.groups, order: item.order, measure: item.measure });
  if (!split) return { kind: 'chart', groups: across.groups, series: [], values: [across.keys.map((keys) => together(keys.map((key) => groups.get(key))).value(how))], count: total.records };
  const deep = axisOf(split, context, series, { most: DASHBOARD_MOST.series, order: 'group', measure: item.measure });
  const values = deep.keys.map((ones) => across.keys.map((keys) => together(keys.flatMap((key) => ones.map((one) => cells.get(key)?.get(one)))).value(how)));
  return { kind: 'chart', groups: across.groups, series: deep.groups, values, count: total.records };
}
type Key = string | number | boolean | null;
function tallyIn(all: Map<Key, Tally>, key: Key): Tally {
  let tally = all.get(key);
  if (!tally) all.set(key, tally = new Tally());
  return tally;
}
function together(tallies: readonly (Tally | undefined)[]): Tally {
  const sum = new Tally();
  for (const one of tallies) if (one) sum.merge(one);
  return sum;
}
