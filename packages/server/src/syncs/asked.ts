import { AppError, phrase, t } from '@toastable/shared';
import type { ChangeSync, CreatedSync, CreateSync, Id, LinkedSyncNames, LinkSyncNames, Said, SyncedAlong, SyncLack, SyncZoneChoice } from '@toastable/shared';
import type { Gate } from '../data/gate.ts';
import { refuseReadOnly } from '../data/records/request.ts';
import type { RecordStore } from '../data/records/store.ts';
import { limitsOn, readInFull } from '../data/structure/reach.ts';
import type { Sources } from '../data/structure/reach.ts';
import { missing } from '../data/structure/request.ts';
import { askAgain, changeSync, conditionProblem, makeSyncs, setState, takeOver as moveTo, tiedTo } from '../data/syncs/making.ts';
import { linkNames as makeNames, needNaming } from '../data/syncs/names/making.ts';
import { stopFollowing } from '../data/syncs/names/again.ts';
import { howFor, lacksOf, mayLinkNames, wishOf } from '../data/syncs/rights.ts';
import type { Holder, Wish } from '../data/syncs/rights.ts';
import { readSync, syncsBeside } from '../data/syncs/rows.ts';
import { needZoned, writeZones } from '../data/syncs/zones.ts';
import type { End, Sync } from '../data/syncs/rows.ts';
import { asValue } from '../language/said.ts';
import { restUnfit } from './beside.ts';
import type { Judging } from './beside.ts';

const SAID: Record<SyncLack, string> = {
  sourceAccess: phrase('to manage access to the source table'), sourceExport: phrase('to export the source table'), sourceRecords: phrase('to see all records of the source table'),
  sourceFields: phrase('to see every chosen field, and every field of the conditions, in full'), sourceEdit: phrase('to edit every field that goes back'), sourceCreate: phrase('to create records in the source table'),
  sourceDelete: phrase('to delete records in the source table'), sourceStructure: phrase('to change the fields of the source table'),
  copyRecords: phrase('to see all records of the table that names are linked to, and to edit the link'),
  copyStructure: phrase('to add tables to the base of the copy'), copyAccess: phrase('to manage access to the base of the copy'),
};
function needNothing(lacks: readonly SyncLack[]): void {
  const [first, ...others] = [...new Set(lacks)].map((lack): Said => SAID[lack]);
  if (first === undefined) return;
  const rights = asValue(others.reduce((before, next) => phrase('{before}, and {next}', { before: asValue(before), next: asValue(next) }), first));
  throw new AppError('notAllowed', phrase('For this you need the right {rights}', { rights }));
}
/** One that belongs to neither side of this base answers like one that doesn't exist. */
export function syncIn({ db }: RecordStore, gate: Gate, baseId: Id<'base'>, id: Id<'sync'>): Sync {
  const sync = readSync(db, id);
  if (!sync || (sync.copy.baseId !== baseId && sync.source.baseId !== baseId) || gate.actor.kind !== 'user') throw missing();
  return sync;
}

type Chosen = CreateSync['fields'];
interface Going { keeperId: Id<'user'>; source: End; intoBase: Id<'base'>; /** Those that are synced already. */ known?: Wish['fields']; /** See `howFor`. */ coming?: readonly Id<'table'>[] }
/** The fields as they would go along. That depends on the other syncs of the keeper, not on those of whoever asks. */
function wished(store: RecordStore, { keeperId, source, intoBase, known = [], coming = [] }: Going, chosen: Chosen): Wish['fields'] {
  const how = howFor(store, keeperId, source, intoBase, coming);
  return chosen.map(({ fieldId, goesBack }) => ({ sourceId: fieldId, goesBack, how: known.find(({ sourceId }) => sourceId === fieldId)?.how ?? how(fieldId)?.how ?? 'value' }));
}
function needUsable(store: RecordStore, { source, fields, conditions }: Wish): void {
  const schema = store.memory.schema(source.baseId);
  if (!schema) throw missing();
  if (fields.some(({ sourceId }) => schema.fields.get(sourceId)?.type === 'button')) throw new AppError('invalidValue', phrase('A button cannot go along'), { path: ['fields'] });
  const problem = conditionProblem(schema, source.tableId, conditions);
  if (problem) throw new AppError('invalidValue', problem, { path: ['conditions'] });
}
/** Says of which of the tables that come along something is wrong. */
function inAlong<T>(index: number, work: () => T): T {
  try { return work(); } catch (error) {
    if (error instanceof AppError) throw new AppError(error.code, error.said, { path: ['along', index, ...(error.path ?? [])] });
    throw error;
  }
}
/** Comes first, so that a table that is closed and one that doesn't exist answer the same. Whoever can't open the source doesn't learn either which tables are beside it. */
function needOpen({ memory }: RecordStore, { gate }: Holder, source: End, along: readonly SyncedAlong[]): void {
  const isOpen = (id: Id<'table'>): boolean => gate.table(id).permissions.size > 0;
  along.forEach(({ sourceTableId: id }, index) => inAlong(index, () => { if (memory.baseOf(id) !== source.baseId || !isOpen(id) || !isOpen(source.tableId)) throw missing(); }));
}
/**
 * Whether this person may sync each of these tables with their own rights. Only tables that a chosen link leads to, so that nothing comes along that nobody
 * expects, and none twice: a link would not know which copy it means. `source`, `chosen`: the sync they come along with.
 */
function needAlong(store: RecordStore, holder: Holder, { keeperId, source, intoBase, chosen, along }: Going & { chosen: Chosen; along: readonly SyncedAlong[] }): Wish[] {
  const schema = store.memory.schema(source.baseId);
  const reached = new Set(chosen.flatMap(({ fieldId }) => { const field = schema?.fields.get(fieldId); return field?.type === 'link' && field.tableId === source.tableId ? [field.options.tableId] : []; }));
  const known = new Set([source.tableId, ...syncsBeside(store.db, { source, copy: { baseId: intoBase, tableId: source.tableId }, keeperId }).map((sync) => sync.source.tableId)]);
  const coming = [source.tableId, ...along.map(({ sourceTableId }) => sourceTableId)];
  return along.map((input, index) => inAlong(index, () => {
    const tableId = input.sourceTableId;
    if (!reached.has(tableId)) throw new AppError('invalidValue', phrase('None of the chosen fields links to this table'), { path: ['sourceTableId'] });
    if (known.has(tableId)) throw new AppError('conflict', phrase('This table is synced into this base already, so the link leads there'), { path: ['sourceTableId'] });
    const from = { baseId: source.baseId, tableId };
    const wish = { ...input, source: from, intoBase, fields: wished(store, { keeperId, source: from, intoBase, coming }, input.fields) };
    needNothing(lacksOf(store, holder, wish));
    needUsable(store, wish);
    needZones(store, holder, from, input);
    return wish;
  }));
}

/** Whether the zones can be chosen like that. Those for the source are tried without saving, so that afterwards nothing is made by halves. */
function needZones(store: RecordStore, holder: Holder, source: End, { zones = [], fields }: { zones?: readonly SyncZoneChoice[] | undefined; fields: readonly { fieldId: Id<'field'> }[] }): void {
  needZoned(store, source, zones, new Set(fields.map(({ fieldId }) => fieldId)));
  if (zones.some(({ inSource }) => inSource) && !holder.gate.table(source.tableId).permissions.has('schema.manage')) needNothing(['sourceStructure']);
  writeZones(store, holder, source, zones, true);
}

export function create(judging: Judging, holder: Holder, baseId: Id<'base'>, { along, ...input }: CreateSync): CreatedSync {
  const { store } = judging;
  const { gate } = holder;
  refuseReadOnly(gate);
  const keeperId = gate.userId;
  const sourceBase = store.memory.baseOf(input.sourceTableId);
  if (!keeperId || !sourceBase || gate.table(input.sourceTableId).permissions.size === 0) throw missing();
  if (sourceBase === baseId) throw new AppError('conflict', phrase('The copy goes into another base. Inside one base, use links and lookups'), { path: ['sourceTableId'] });
  const source = { baseId: sourceBase, tableId: input.sourceTableId };
  needOpen(store, holder, source, along);
  // How a link goes along depends on those that work.
  restUnfit(judging, { source, copy: { baseId, tableId: input.sourceTableId }, keeperId });
  const going = { keeperId, source, intoBase: baseId };
  const wish = { ...input, source, intoBase: baseId, fields: wished(store, { ...going, coming: along.map(({ sourceTableId }) => sourceTableId) }, input.fields) };
  needNothing(lacksOf(store, holder, wish));
  needUsable(store, wish);
  needZones(store, holder, source, input);
  const beside = needAlong(store, holder, { ...going, chosen: input.fields, along });
  const [first, ...others] = makeSyncs(store, { source, baseId, keeperId, wanted: [input, ...along] });
  for (const one of [input, ...along]) writeZones(store, holder, { baseId: sourceBase, tableId: one.sourceTableId }, one.zones, false);
  return { ...first!, along: others, warnings: [...new Set([wish, ...beside].flatMap((one) => warningsFor(store, one)))] };
}
/** Whether anything that goes along is closed to somebody in the source. */
function warningsFor(store: RecordStore, { source, fields }: Wish): string[] {
  const schema = store.memory.schema(source.baseId);
  const found: Sources = { fields: new Set(), tables: new Set([source.tableId]) };
  if (schema) for (const { sourceId } of fields) readInFull(schema, sourceId, found);
  const limits = limitsOn(store.db, found);
  return [
    ...(limits.fields ? [t('Some people cannot see one of these fields in its own base. Whoever has access to the base of the copy can see it there.')] : []),
    ...(limits.tables ? [t('Some people have limited access to the source. Its rules do not hold in the copy, where the roles of that base count.')] : []),
  ];
}

/** Answers the syncs that came along. */
export function change(judging: Judging, holder: Holder, sync: Sync, { along = [], ...input }: ChangeSync): Id<'sync'>[] {
  const { store } = judging;
  refuseReadOnly(holder.gate);
  restUnfit(judging, sync);
  const { source, copy, keeperId } = sync;
  needOpen(store, holder, source, along);
  const before = wishOf(store, sync);
  const going = { keeperId, source, intoBase: copy.baseId };
  const given = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as Partial<Pick<Wish, 'conditions' | 'mayCreate' | 'mayDelete' | 'mayAddOptions'>>;
  const wish = { ...before, ...given, fields: input.fields ? wished(store, { ...going, known: before.fields, coming: along.map(({ sourceTableId }) => sourceTableId) }, input.fields) : before.fields };
  needNothing(lacksOf(store, holder, wish, true));
  // One that is gone for everybody would only be passed over.
  const schema = store.memory.schema(source.baseId);
  if (input.fields?.some(({ fieldId }) => !schema?.fields.has(fieldId))) needNothing(['sourceFields']);
  needUsable(store, wish);
  // Two syncs only make a link together if one person keeps both.
  if (along.length > 0 && keeperId !== holder.gate.userId) throw new AppError('conflict', phrase('Somebody else keeps this sync. Take it over first, then its links can lead to tables that you sync'), { path: ['along'] });
  needAlong(store, holder, { ...going, chosen: wish.fields.map(({ sourceId, goesBack }) => ({ fieldId: sourceId, goesBack })), along });
  needZones(store, holder, source, { zones: input.zones, fields: wish.fields.map(({ sourceId }) => ({ fieldId: sourceId })) });
  const made = changeSync(store, sync, { ...input, along }, holder.gate.userId!).map(({ id }) => id);
  for (const { sourceTableId, zones } of [{ sourceTableId: source.tableId, zones: input.zones ?? [] }, ...along]) writeZones(store, holder, { baseId: source.baseId, tableId: sourceTableId }, zones, false);
  return made;
}
/** The link works with the rights of the keeper later, so whoever makes it needs as much themselves. */
export function linkNames(store: RecordStore, holder: Holder, sync: Sync, input: LinkSyncNames): LinkedSyncNames {
  refuseReadOnly(holder.gate);
  const { table, makes } = input;
  const schema = store.memory.schema(sync.copy.baseId);
  if (!schema || ('id' in table && (!schema.tables.has(table.id) || holder.gate.table(table.id).permissions.size === 0))) throw missing();
  if ('id' in table && makes) needNaming(store.db, schema, table.id);
  needNothing([...lacksOf(store, holder, wishOf(store, sync), true), ...('id' in table && !mayLinkNames(schema, holder, sync.copy.tableId, { tableId: table.id, makes }) ? ['copyRecords'] as const : [])]);
  return makeNames(store, holder.gate, sync, input);
}
export function unlinkNames(store: RecordStore, holder: Holder, sync: Sync, fieldId: Id<'field'>): void {
  refuseReadOnly(holder.gate);
  if (!sync.names.some((rule) => rule.fieldId === fieldId)) throw missing();
  stopFollowing(store, sync, [fieldId], holder.gate.userId);
}
export function goOn(store: RecordStore, holder: Holder, sync: Sync): void {
  refuseReadOnly(holder.gate);
  needNothing(lacksOf(store, holder, wishOf(store, sync), true));
  if (sync.reason === null) throw new AppError('conflict', phrase('This sync is on already'));
  setState(store.db, sync.id, null, new Date(store.nowMs).toISOString(), holder.gate.userId);
}
export function takeOver(store: RecordStore, holder: Holder, sync: Sync): void {
  refuseReadOnly(holder.gate);
  const all = tiedTo(store.db, sync, store.memory.schema(sync.copy.baseId));
  const by = holder.gate.userId!;
  needNothing(all.flatMap((one) => lacksOf(store, holder, wishOf(store, one, { by, on: all }), true)));
  moveTo(store.db, all, by, new Date(store.nowMs).toISOString());
}
export function compare(store: RecordStore, sync: Sync): void {
  if (sync.reason !== null) throw new AppError('conflict', phrase('This sync is paused. Let it go on first'));
  askAgain(store.db, sync.id);
}
