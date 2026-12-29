import { GOING_BACK, fieldsInFilter } from '@toastable/shared';
import type { FilterGroup, Id, SyncOfferLink, SyncHow, SyncLack, SyncOffer } from '@toastable/shared';
import type { BaseSchema, LinkField } from '../memory/schema.ts';
import type { RecordStore } from '../records/store.ts';
import { isReadable, isReadableInFull, limitsOn, readInFull, seesAllRecords } from '../structure/reach.ts';
import type { Sources } from '../structure/reach.ts';
import { missing } from '../structure/request.ts';
import type { Builder } from '../structure/request.ts';
import type { NamesRule } from './names/rows.ts';
import { comingHows } from './nextShapes.ts';
import { syncsOfBase, workingBeside } from './rows.ts';
import type { End, Sync } from './rows.ts';
import { shapeOf } from './shapes.ts';

/** With whose rights a sync works, or who wants to change it. */
export type Holder = Pick<Builder, 'gate' | 'may'>;
export interface Wish {
  source: End; intoBase: Id<'base'>; fields: readonly { sourceId: Id<'field'>; how: SyncHow; goesBack: boolean }[]; conditions: FilterGroup | null;
  mayCreate: boolean; mayDelete: boolean; mayAddOptions: boolean; /** Links of the base of the copy that follow names. */ names?: readonly NamesRule[];
}
/**
 * What it needs from now on: each field as it goes along once it is settled, not as it did until now. Ask this before anything is settled or written.
 * `kept`: with this keeper instead, and these on that rest now.
 */
export function wishOf(store: RecordStore, sync: Sync, kept: { by: Id<'user'>; on: readonly Sync[] } = { by: sync.keeperId, on: [sync] }): Wish {
  const [source, copy] = [store.memory.schema(sync.source.baseId), store.memory.schema(sync.copy.baseId)];
  const on = new Set(kept.on.map(({ id }) => id));
  const hows = source && copy ? comingHows(sync, source, copy, [...kept.on, ...workingBeside(store.db, { ...sync, keeperId: kept.by }).filter(({ id }) => !on.has(id))]) : null;
  const fields = sync.fields.flatMap(({ slot, sourceId, how, wantsBack }) => { const next = hows ? hows.get(slot) : how; return next ? [{ sourceId, how: next, goesBack: wantsBack }] : []; });
  return { ...sync, intoBase: sync.copy.baseId, fields };
}

/**
 * What the holder is missing for such a sync. Empty: nothing. Asked when a sync is made or changed, and before each piece of its work. A field that is gone and one
 * that is hidden count the same, except for one that the sync itself has already and that is gone for everybody.
 */
export function lacksOf(store: RecordStore, holder: Holder, wish: Wish, isKept = false): SyncLack[] {
  const { source, fields, conditions } = wish;
  const copy = store.memory.schema(wish.intoBase);
  const lacks: SyncLack[] = lacksInCopy(holder, wish.intoBase);
  const closed = (wish.names ?? []).filter((rule) => !mayFollow(copy, holder, rule));
  // Whoever can't see the link must not learn from this that there is one.
  if (closed.length > 0) lacks.push(closed.some(({ fieldId }) => copy && isReadable(holder.gate, copy, fieldId)) ? 'copyRecords' : 'copyAccess');
  const schema = store.memory.schema(source.baseId);
  const access = holder.gate.table(source.tableId);
  // Whoever can't open the table learns nothing more about it.
  if (!schema?.tables.has(source.tableId) || access.permissions.size === 0) return ['sourceAccess', ...lacks];
  const isGone = (id: Id<'field'>): boolean => isKept && !schema.fields.has(id);
  if (![...fields.filter(({ sourceId }) => !isGone(sourceId)).map((field) => seesField(holder, schema, source.tableId, field)),
    ...(conditions ? [...fieldsInFilter(conditions)].filter((id) => !isGone(id)).map((id) => isOf(schema, source.tableId, id) && isReadableInFull(holder.gate, schema, id)) : [])].every(Boolean)) lacks.push('sourceFields');
  // One that can't go back at the moment, because its link is only names here, may be able to later.
  if (fields.some(({ sourceId, goesBack }) => goesBack && !isGone(sourceId) && access.fields.get(sourceId) !== 'editable')) lacks.push('sourceEdit');
  const { mayCreate, mayDelete, mayAddOptions } = lacksForChanges(holder, source);
  return [...lacksInSource(holder, source), ...lacks, ...(wish.mayCreate ? mayCreate : []), ...(wish.mayDelete ? mayDelete : []), ...(wish.mayAddOptions ? mayAddOptions : [])];
}
const isOf = (schema: BaseSchema, tableId: Id<'table'>, id: Id<'field'>): boolean => schema.fields.get(id)?.tableId === tableId;
/** A link that stays one only leads to records that a sync beside this one has taken along with rights of its own. */
const seesField = ({ gate }: Holder, schema: BaseSchema, tableId: Id<'table'>, { sourceId, how }: Wish['fields'][number]): boolean =>
  isOf(schema, tableId, sourceId) && (GOING_BACK.has(how) ? isReadable(gate, schema, sourceId) : isReadableInFull(gate, schema, sourceId));

function lacksInSource({ gate }: Holder, { tableId }: End): SyncLack[] {
  const { permissions } = gate.table(tableId);
  return [...(permissions.has('access.manage') ? [] : ['sourceAccess'] as const), ...(permissions.has('export') ? [] : ['sourceExport'] as const), ...(seesAllRecords(gate, tableId) ? [] : ['sourceRecords'] as const)];
}
function lacksInCopy({ may }: Holder, baseId: Id<'base'>): SyncLack[] {
  const base = { level: 'base', id: baseId } as const;
  return [...(may('schema.manage', base) ? [] : ['copyStructure'] as const), ...(may('access.manage', base) ? [] : ['copyAccess'] as const)];
}
/** Of the first field, where a new name can be typed. In any other one nothing is made. */
const TYPED: ReadonlySet<string | undefined> = new Set(['text', 'longText']);
/** Whether the holder could do by hand what the sync does for them there. What is in the trash waits, and needs nothing. */
function mayFollow(schema: BaseSchema | null, holder: Holder, { fieldId, ...rule }: NamesRule): boolean {
  const link = schema?.fields.get(fieldId);
  return !schema || !link || !schema.tables.has(rule.tableId) || (holder.gate.table(link.tableId).fields.get(fieldId) === 'editable' && mayLinkNames(schema, holder, link.tableId, rule));
}
/** The same for a link that is still to be made in this table. */
export function mayLinkNames(schema: BaseSchema, { gate }: Holder, from: Id<'table'>, { tableId, makes }: Pick<NamesRule, 'tableId' | 'makes'>): boolean {
  const { permissions, fields } = gate.table(tableId);
  const first = schema.tables.get(tableId)?.primaryFieldId;
  return gate.table(from).permissions.has('record.update') && seesAllRecords(gate, tableId) && !!first && isReadableInFull(gate, schema, first)
    && (!makes || (permissions.has('record.create') && permissions.has('record.update') && (!TYPED.has(schema.fields.get(first)?.type) || fields.get(first) === 'editable')));
}
function lacksForChanges({ gate }: Holder, { tableId }: End): SyncOffer['missingFor'] {
  const { permissions } = gate.table(tableId);
  const need = (has: boolean, lack: SyncLack): SyncLack[] => (has ? [] : [lack]);
  return { mayCreate: need(permissions.has('record.create'), 'sourceCreate'), mayDelete: need(permissions.has('record.delete'), 'sourceDelete'), mayAddOptions: need(permissions.has('schema.manage'), 'sourceStructure') };
}

/** How the chosen fields of a table go along in a sync into that base that this person keeps, whoever chooses them. `coming`: tables that get a sync at the same moment. */
export function howFor(store: RecordStore, keeperId: Id<'user'> | null, source: End, intoBase: Id<'base'>, coming: readonly Id<'table'>[] = []): (id: Id<'field'>) => ReturnType<typeof shapeOf> {
  const schema = store.memory.schema(source.baseId);
  const beside = keeperId ? workingBeside(store.db, { source, copy: { baseId: intoBase, tableId: source.tableId }, keeperId }).map((sync) => sync.source.tableId) : [];
  // A table that links to itself brings what it links to.
  const there = new Set([...beside, ...coming, source.tableId]);
  return (id) => {
    const field = schema?.fields.get(id);
    return schema && field ? shapeOf(schema, field, { asLink: field.type === 'link' && there.has(field.options.tableId) }) : null;
  };
}

/** Where a link leads, and what the base of the copy has of that table. Only who manages access there learns that somebody else keeps a copy. */
function linkFor({ db }: RecordStore, { gate, may }: Holder, source: End, intoBase: Id<'base'>, field: LinkField): SyncOfferLink {
  const { tableId } = field.options;
  const mayGoBack = gate.table(source.tableId).fields.get(field.id) === 'editable';
  if (gate.table(tableId).permissions.size === 0) return { tableId: null, mayGoBack, copy: null };
  const there = syncsOfBase(db, intoBase).filter((sync) => sync.copy.baseId === intoBase && sync.source.tableId === tableId);
  const own = there.filter(({ keeperId }) => keeperId === gate.userId);
  if (own.length > 0) return { tableId, mayGoBack, copy: own.some(({ reason }) => reason === null) ? 'on' : 'paused' };
  return { tableId, mayGoBack, copy: there.length > 0 && may('access.manage', { level: 'base', id: intoBase }) ? 'another' : null };
}

/** What a table offers to this person for a sync into that base. */
export function offerOf(store: RecordStore, holder: Holder, source: End, intoBase: Id<'base'>): SyncOffer {
  const schema = store.memory.schema(source.baseId);
  const access = holder.gate.table(source.tableId);
  if (!schema?.tables.has(source.tableId) || access.permissions.size === 0) throw missing();
  const shape = howFor(store, holder.gate.userId, source, intoBase);
  // Whoever doesn't manage access there doesn't learn that there are rules, and can't make the sync either.
  const isManager = access.permissions.has('access.manage');
  const isLimited = (fieldId: Id<'field'>): boolean => {
    const found: Sources = { fields: new Set(), tables: new Set() };
    readInFull(schema, fieldId, found);
    const limits = limitsOn(store.db, found);
    return isManager && (limits.fields || limits.tables);
  };
  const lacks = [...lacksInSource(holder, source), ...lacksInCopy(holder, intoBase)];
  const copy = store.memory.schema(intoBase);
  return {
    fields: (schema.tables.get(source.tableId)?.fields ?? []).filter((field) => (access.fields.get(field.id) ?? 'hidden') !== 'hidden').map((field) => {
      const found = shape(field.id);
      const mayGoBack = found !== null && GOING_BACK.has(found.how);
      const sees = !found || seesField(holder, schema, source.tableId, { sourceId: field.id, how: found.how, goesBack: false });
      return {
        fieldId: field.id, how: found?.how ?? null, type: found?.type ?? null, mayGoBack,
        missing: [...(sees ? [] : ['sourceFields'] as const), ...(mayGoBack && access.fields.get(field.id) !== 'editable' ? ['sourceEdit'] as const : [])],
        isLimited: isLimited(field.id), ...(field.type === 'link' ? { link: linkFor(store, holder, source, intoBase, field) } : {}),
      };
    }),
    zones: copy && lacks.length === 0 ? { source: schema.timeZone, copy: copy.timeZone } : null,
    isLimited: isManager && limitsOn(store.db, { fields: new Set(), tables: new Set([source.tableId]) }).tables,
    missing: lacks, missingFor: lacksForChanges(holder, source),
  };
}
