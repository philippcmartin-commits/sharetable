import { AppError, NAMING_TYPES, newId, phrase } from '@toastable/shared';
import type { ChangeSync, Field, FilterGroup, Id, Said, SyncedAlong, SyncZoneChoice } from '@toastable/shared';
import { isId, leavesOf } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import { inTransaction } from '../../db/open.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';
import type { RecordStore } from '../records/store.ts';
import { writeField } from '../structure/fields.ts';
import { freeName, nextPosition } from '../structure/request.ts';
import { filterProblem } from '../structure/settle.ts';
import { insertView } from '../structure/tables.ts';
import { writeLog } from './log.ts';
import type { LogLine } from './log.ts';
import { askComparison, askLinked, insertSync, needRoom, readSync, releaseField, removeSync, syncsBeside, writeKeeper, writeOptions, writeSettings, writeState, writeWantsBack, writeZone } from './rows.ts';
import type { End, Sync } from './rows.ts';
import { needsSettling } from './nextShapes.ts';
import { addSyncFields, settleShapes } from './shapeChanges.ts';
import { shapeOf } from './shapes.ts';

/** Why these conditions can't work for the source any more, or null. A value that is gone would match nothing, and then the copy would lose all its records. */
export function conditionProblem(schema: BaseSchema, tableId: Id<'table'>, conditions: FilterGroup | null): Said | null {
  if (!conditions) return null;
  const problem = filterProblem(conditions, tableId, (id) => schema.fields.get(id));
  if (problem) return problem;
  const isGone = leavesOf(conditions).some(({ fieldId, value }) => {
    const field = schema.fields.get(fieldId);
    if (field?.type !== 'singleSelect' && field?.type !== 'multiSelect') return false;
    return [value].flat().some((one) => isId('option', one) && !field.options.options.some((option) => option.id === one));
  });
  return isGone ? phrase('The conditions use an option that does not exist') : null;
}

interface Making { source: End; baseId: Id<'base'>; keeperId: Id<'user'>; /** Each becomes a table with a sync of its own. All their sources are in one base. */ wanted: readonly SyncedAlong[] }
interface MadeSync { id: Id<'sync'>; tableId: Id<'table'> }
/*
 * A sync can turn a field of a copy into a link or back. Nothing says before what that means for people who look at a page by link, and the source can be changed
 * by somebody else than its keeper. So these changes are done in nobody's name: a page that shows something else afterwards is left out until it is confirmed.
 */
/** The new tables with their fields, one view and one sync each, all or none. The records follow. Rights have been checked. */
export function makeSyncs(store: RecordStore, making: Making): MadeSync[] {
  const look = store.lookAtBase(making.source.baseId);
  if (!look) throw notThere();
  const into = store.lookAtBase(making.baseId);
  try {
    return store.structure(making.baseId, (db, now) => {
      const made = insertSyncs(db, look.stage.schema, making, now);
      const rewritten = settleShapes(db, made[0]!.id, look.stage, into?.stage ?? null, now);
      return { value: made, rewritten: rewritten.filter((one) => !made.some(({ tableId }) => tableId === one)) };
    });
  } finally { look.release(); into?.release(); }
}
/** Inside a structure change. All tables come before the first field, so that a link finds what it leads to. Whoever calls settles the shapes. */
function insertSyncs(db: Database, schema: BaseSchema, { source: { baseId: sourceBase }, baseId, keeperId, wanted }: Making, now: string): MadeSync[] {
  const planned = wanted.map((input) => {
    const source = { baseId: sourceBase, tableId: input.sourceTableId };
    const table = schema.tables.get(source.tableId);
    if (!table) throw notThere();
    const chosen = input.fields.map(({ fieldId, goesBack }) => ({ fieldId, goesBack, newId: newId('field'), mustName: false, zone: chosenZone(input.zones, fieldId) }));
    const primary = chosen.find(({ fieldId }) => fieldId === table.primaryFieldId) ?? chosen.find(({ fieldId }) => isNaming(schema, schema.fields.get(fieldId)));
    if (!primary) throw new AppError('invalidValue', 'One of the fields has to name the records of the copy, so it needs a text of its own', { path: ['fields'] });
    primary.mustName = true;
    return { input, source, chosen, primary, name: input.name ?? table.name, id: newId('sync'), tableId: newId('table') };
  });
  for (const { input, source, name, id, tableId } of planned) {
    needRoom(db, source, baseId);
    prepared(db, "INSERT INTO tables (id, base_id, name, description, position, created_at) VALUES (?, ?, ?, '', ?, ?)")
      .run(tableId, baseId, freeName(db, 'tables', baseId, name), nextPosition(db, 'tables', baseId), now);
    insertSync(db, { ...input, id, source, copy: { baseId, tableId }, keeperId, now });
  }
  for (const { chosen, primary, id, tableId } of planned) {
    addSyncFields(db, id, schema, chosen, now);
    prepared(db, 'UPDATE tables SET primary_field_id = ? WHERE id = ?').run(primary.newId, tableId);
    insertView(db, tableId, now);
    writeLog(db, id, now, [{ kind: 'made', by: keeperId }]);
  }
  return planned.map(({ id, tableId }) => ({ id, tableId }));
}
const notThere = (): AppError => new AppError('notFound', 'This does not exist, or you have no access to it');
const isNaming = (schema: BaseSchema, field: Field | undefined): boolean => { const shape = field && shapeOf(schema, field); return !!shape && NAMING_TYPES.has(shape.type); };

/** One that goes into the field of the source is not kept here as well: if somebody takes it out there, it is asked for again. */
const chosenZone = (zones: readonly SyncZoneChoice[] = [], id: Id<'field'>): SyncZoneChoice['timeZone'] | null => zones.find(({ fieldId, inSource }) => fieldId === id && !inSource)?.timeZone ?? null;
/** Rights have been checked for the sync as it will be, and for those that come `along`, which are answered. */
export function changeSync(store: RecordStore, sync: Sync, { along = [], ...change }: ChangeSync, by: Id<'user'>): MadeSync[] {
  const look = store.lookAtBase(sync.source.baseId);
  if (!look) throw new AppError('conflict', 'The source of this sync is not there at the moment');
  const copy = store.lookAtBase(sync.copy.baseId);
  try {
    return store.structure(sync.copy.baseId, (db, now) => {
      const made = insertSyncs(db, look.stage.schema, { source: sync.source, baseId: sync.copy.baseId, keeperId: sync.keeperId, wanted: along }, now);
      writeSettings(db, { id: sync.id, conditions: change.conditions === undefined ? sync.conditions : change.conditions,
        mayCreate: change.mayCreate ?? sync.mayCreate, mayDelete: change.mayDelete ?? sync.mayDelete, mayAddOptions: change.mayAddOptions ?? sync.mayAddOptions });
      if (change.fields) {
        const wanted = new Map(change.fields.map((one) => [one.fieldId, one]));
        for (const field of sync.fields) {
          const now = wanted.get(field.sourceId);
          if (!now) releaseField(db, sync.id, field.slot);
          else if (now.goesBack !== field.wantsBack) writeWantsBack(db, sync.id, field.slot, now.goesBack);
          // A new record can't begin with a value that nobody may enter here.
          if (now && !now.goesBack) prepared(db, 'UPDATE fields SET default_value = NULL WHERE id = ?').run(field.copyId);
        }
        const known = new Set(sync.fields.map((field) => field.sourceId));
        addSyncFields(db, sync.id, look.stage.schema, change.fields.filter(({ fieldId }) => !known.has(fieldId)).map((one) => ({ ...one, newId: newId('field'), mustName: false, zone: chosenZone(change.zones, one.fieldId) })), now);
      }
      for (const { slot, sourceId } of sync.fields) { const zone = chosenZone(change.zones, sourceId); if (zone) writeZone(db, sync.id, slot, zone); }
      // Another zone changes no moment, so there is nothing to compare.
      if (along.length > 0 || Object.entries(change).some(([key, value]) => key !== 'zones' && value !== undefined)) askComparison(db, sync.id);
      writeLog(db, sync.id, now, [{ kind: 'changed', by }]);
      return { value: made, rewritten: settleShapes(db, sync.id, look.stage, copy?.stage ?? null, now).filter((one) => !made.some(({ tableId }) => tableId === one)) };
    });
  } finally { look.release(); copy?.release(); }
}

/**
 * Before each piece of work: options that people added in the copy go to the source, and then type and options of all fields follow it. true: something was done,
 * so the bases have to be looked at anew. `restUnfit`: lets those beside rest that can't work any more, before anything is done for them. true: there was one.
 */
export function followSource(store: RecordStore, sync: Sync, restUnfit: () => boolean): boolean {
  const look = store.lookAtBase(sync.source.baseId);
  const copy = store.memory.schema(sync.copy.baseId);
  if (!look || !copy) return false;
  try {
    const added = sync.mayAddOptions ? sync.fields.flatMap((field) => {
      const next = field.goesBack && withAdded(field.options, look.stage.schema.fields.get(field.sourceId), copy.fields.get(field.copyId));
      return next ? [next] : [];
    }) : [];
    if (added.length > 0) {
      look.release();
      store.structure(sync.source.baseId, (db) => { for (const field of added) writeField(db, field); return { value: undefined }; }, sync.keeperId);
      return true;
    }
    if (!needsSettling(store.db, sync, look.stage.schema, copy)) return rememberOptions(store.db, sync, look.stage.schema);
    if (restUnfit()) return true;
    const before = store.lookAtBase(sync.copy.baseId);
    try { store.structure(sync.copy.baseId, (db, now) => ({ value: undefined, rewritten: settleShapes(db, sync.id, look.stage, before?.stage ?? null, now) })); } finally { before?.release(); }
    return true;
  } finally { look.release(); }
}
/** The field of the source with the options that only the copy has, and that were not taken out of the source. null: there are none. */
function withAdded(known: ReadonlySet<string>, source: Field | undefined, copy: Field | undefined): Field | null {
  if ((source?.type !== 'singleSelect' && source?.type !== 'multiSelect') || source.type !== copy?.type) return null;
  const { options } = source.options;
  const fresh = copy.options.options.filter(({ id }) => !known.has(id) && !options.some((one) => one.id === id));
  if (fresh.length === 0) return null;
  const taken = new Set(options.map(({ name }) => name.trim().toLowerCase()));
  const named = fresh.map((option) => {
    let { name } = option;
    for (let number = 2; taken.has(name.trim().toLowerCase()); number += 1) name = `${option.name.slice(0, 190)} ${number}`;
    taken.add(name.trim().toLowerCase());
    return { ...option, name };
  });
  return { ...source, options: { ...source.options, options: [...options, ...named] } } as Field;
}
/** Nothing to settle, but the source may have got an option that the copy had first. */
function rememberOptions(db: Database, sync: Sync, schema: BaseSchema): false {
  const changed = sync.fields.filter((field) => {
    const from = schema.fields.get(field.sourceId);
    return (from?.type === 'singleSelect' || from?.type === 'multiSelect') && (from.options.options.length !== field.options.size || from.options.options.some(({ id }) => !field.options.has(id)));
  });
  if (changed.length > 0) inTransaction(db, () => { for (const field of changed) writeOptions(db, sync.id, field.slot, schema.fields.get(field.sourceId)!); });
  return false;
}

/** The copy stays as an ordinary table. Links that lead to it from other copies become ordinary ones too. */
export function endSync(store: RecordStore, sync: Sync, by: Id<'user'> | null): void {
  store.structure(sync.copy.baseId, (db, now) => {
    const beside = syncsBeside(db, sync).filter(({ id }) => id !== sync.id);
    const schema = store.memory.schema(sync.copy.baseId);
    for (const other of beside) for (const field of other.fields) {
      const to = schema?.fields.get(field.copyId);
      if (field.how !== 'link' || to?.type !== 'link' || to.options.tableId !== sync.copy.tableId) continue;
      releaseField(db, other.id, field.slot);
      writeLog(db, other.id, now, [{ kind: 'released', sourceFieldId: field.sourceId, fieldId: field.copyId }]);
    }
    removeSync(db, sync.id);
    return { value: undefined };
  }, by);
}

/** This sync and those it is tied to by links. They only work together, so one person keeps them all. */
export function tiedTo(db: Database, sync: Sync, schema: BaseSchema | null): Sync[] {
  const all = syncsBeside(db, sync);
  const leadsTo = (one: Sync): Id<'table'>[] => one.fields.flatMap((field) => { const to = field.how === 'link' ? schema?.fields.get(field.copyId) : undefined; return to?.type === 'link' ? [to.options.tableId] : []; });
  const found = new Set([sync.id]);
  for (let before = 0; before < found.size;) {
    before = found.size;
    const tables = new Set(all.filter(({ id }) => found.has(id)).flatMap((one) => [one.copy.tableId, ...leadsTo(one)]));
    for (const one of all) if (tables.has(one.copy.tableId) || leadsTo(one).some((id) => all.some((other) => found.has(other.id) && other.copy.tableId === id))) found.add(one.id);
  }
  return all.filter(({ id }) => found.has(id));
}
export function takeOver(db: Database, syncs: readonly Sync[], by: Id<'user'>, now: string): void {
  inTransaction(db, () => {
    for (const { id, reason } of syncs) {
      writeKeeper(db, id, by);
      if (reason !== null) writeState(db, id, null);
      writeLog(db, id, now, [{ kind: 'takenOver', by }]);
    }
    const again = syncs.find(({ reason }) => reason !== null);
    if (again) askLinked(db, { ...again, keeperId: by });
  });
}
/** `reason` null: it goes on. */
export function setState(db: Database, id: Id<'sync'>, reason: Sync['reason'], now: string, by: Id<'user'> | null, and: () => void = () => {}): void {
  const line: LogLine = reason === null ? { kind: 'resumed', by } : { kind: 'paused', by, reason };
  inTransaction(db, () => {
    // Somebody may have been faster, or ended it.
    const sync = readSync(db, id);
    if (!sync || sync.reason === reason) return;
    writeState(db, id, reason); writeLog(db, id, now, [line]); and();
    if (reason === null) askLinked(db, sync);
  });
}
/** All records are compared, although nothing says that it is needed. */
export const askAgain = (db: Database, id: Id<'sync'>): void => { inTransaction(db, () => { askComparison(db, id); }); };
