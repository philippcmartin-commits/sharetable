import { AppError, fieldsInColor, fieldsInFilter, phrase, t, viewConfigSchema } from '@toastable/shared';
import type { FilterGroup, Id, Said, ViewConfig } from '@toastable/shared';
import { asValue } from '../../../language/said.ts';
import type { RecordStore } from '../../records/store.ts';
import { createView } from '../../structure/views.ts';
import { Breaks } from '../pace.ts';
import type { Leftovers } from '../parcel/left.ts';
import type { Progress } from '../progress.ts';
import type { Renewal } from '../parcel/renew.ts';
import type { Gate } from '../../gate.ts';
import { unfit } from './fieldInput.ts';
import { fittingName, named } from './names.ts';
import type { ArrivingTable } from './structure.ts';

/** What views, automations and pages are made with. */
export interface Making { store: RecordStore; baseId: Id<'base'>; gate: Gate; renewal: Renewal; left: Leftovers; progress: Progress }
type Records = Exclude<ViewConfig, { type: 'form' }>;

/** Views go through the same function as those from a request. One that names something that is not there comes without it. Returns how many arrived. */
/** `seen`: the IDs of views in all tables. */
export async function arriveViews({ store, baseId, gate, renewal, left, progress }: Making, table: ArrivingTable, seen: Set<string>): Promise<number> {
  const breaks = new Breaks();
  const context = { db: store.db, store, clock: () => store.nowMs };
  const builder = { gate, may: () => true, mayInTrash: () => false };
  const place = { baseId, tableId: table.id };
  const isThere = (id: string): boolean => store.memory.schema(baseId)?.fields.get(id as Id<'field'>)?.tableId === table.id;
  let count = 0;
  for (const there of table.there.views) {
    progress.check();
    await breaks.maybe();
    const name = fittingName(there.name, 'View'); // no text
    const where = `${table.name} / ${name}`;
    const lose = (why: Said): void => { left.add({ where, what: 'view', how: 'missing', why, original: there.config }); };
    if (seen.has(there.id)) { lose(phrase('Another view has the same ID')); continue; }
    seen.add(there.id);
    const parsed = viewConfigSchema.safeParse(renewal.inside(there.config));
    if (!parsed.success) { lose(unfit(parsed.error)); continue; }
    let problem: Said | null = null;
    let isMade = false;
    for (const config of lesser(parsed.data, isThere)) {
      try {
        createView(context, builder, place, { name, config, personal: false, locked: there.locked }, renewal.id('view', there.id));
        isMade = true;
        break;
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        problem ??= error.said;
      }
    }
    if (!isMade) { lose(problem ?? ''); continue; }
    count += 1;
    named(left, 'view', where, there.name, name);
    if (problem !== null) left.add({ where, what: 'view', how: 'changed', why: phrase('Some of its settings are left out. {problem}', { problem: asValue(problem) }), original: there.config });
  }
  if (!store.db.prepare(SHARED).get(table.id)) {
    createView(context, builder, place, { name: t('All records'), config: { type: 'grid', filter: null, sort: [], fields: [], color: null, mayReveal: false, group: [], rowHeight: 'short' }, personal: false, locked: false });
  }
  return count;
}
/** A table keeps at least one shared view, and a form shows no records. */
const SHARED = "SELECT 1 FROM views WHERE table_id = ? AND owner_id IS NULL AND deleted_at IS NULL AND type <> 'form' LIMIT 1";

/** The view as it is, then without what names fields that are not there, then without anything that chooses or colours records. */
function* lesser(config: ViewConfig, isThere: (id: string) => boolean): Generator<ViewConfig> {
  yield config;
  if (config.type === 'form') {
    yield { ...config, fields: config.fields.filter((one) => isThere(one.fieldId)).map((one) => ({ ...one, showIf: one.showIf && allThere(one.showIf, isThere) ? one.showIf : null, linkChoices: null, linkShows: undefined })) };
    return;
  }
  const without = withoutGone(config, isThere);
  yield without;
  yield { ...without, filter: null, color: null, fields: without.fields.map(({ showIf: _showIf, ...column }) => column) };
}
const allThere = (filter: FilterGroup, isThere: (id: string) => boolean): boolean => [...fieldsInFilter(filter)].every(isThere);
function withoutGone(config: Records, isThere: (id: string) => boolean): Records {
  const cover = (id: Id<'field'> | null): Id<'field'> | null => (id && isThere(id) ? id : null);
  const common = {
    filter: config.filter && allThere(config.filter, isThere) ? config.filter : null, color: fieldsInColor(config.color).every(isThere) ? config.color : null,
    sort: config.sort.filter((one) => isThere(one.fieldId)), fields: config.fields.filter((one) => isThere(one.fieldId)).map(({ showIf, ...column }) => (showIf && allThere(showIf, isThere) ? { ...column, showIf } : column)),
  };
  switch (config.type) {
    case 'grid': case 'timeline': return { ...config, ...common, group: config.group.filter((one) => isThere(one.fieldId)) };
    case 'kanban': case 'gallery': return { ...config, ...common, coverFieldId: cover(config.coverFieldId) };
    case 'calendar': return { ...config, ...common, endFieldId: cover(config.endFieldId) };
  }
}
