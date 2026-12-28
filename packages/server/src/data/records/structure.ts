import { AppError, BASE_LIMITS, COMPUTED_TYPES, TOO_MANY_FIELDS } from '@sharetable/shared';
import type { Field, Id } from '@sharetable/shared';
import { FormulaSyntaxError } from '../../formula/tokens.ts';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { oweRefill } from '../automations/members.ts';
import { affectedFields } from '../calculation/affected.ts';
import { compileField, planOf } from '../calculation/plan.ts';
import { recalculateFields } from '../calculation/recalculate.ts';
import { sideOf } from '../memory/linkRows.ts';
import type { Arrived, Memory, Rewrites } from '../memory/memory.ts';
import { loadSchema } from '../memory/schema.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { Stage } from '../memory/stage.ts';
import type { RecordChange } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { noteStructure } from '../syncs/looks.ts';
import { beforeChange, settleApprovals } from '../viewLinks/approvals.ts';
import type { Way } from '../viewLinks/approvals.ts';
import { saveRecords } from './save.ts';

interface StructureResult<T> {
  value: T;
  /** Tables whose cells `work` changed itself, for example to convert a field. */ rewritten?: readonly Id<'table'>[];
  /** Work out every computed field, although no field looks different: the base was away for a while, and time went on. */ everything?: boolean;
  /** Fields that came with all their values and results, so nothing is worked out for them. */ arrived?: Arrived;
  /** Something went to the trash or came from there. */ way?: Way;
}
export type StructureWork<T> = (db: Database, now: string) => StructureResult<T>;

interface Structured<T> { value: T; /** Tables with other cells now. */ touched: Id<'table'>[]; rewrites: Rewrites; changes: readonly RecordChange[] }

/** `mayShare`: whether whoever does this may show an interface to everybody. Otherwise pages that show something else now are left out of their links. */
export function changeStructure<T>(db: Database, memory: Memory, baseId: Id<'base'>, nowMs: number, work: StructureWork<T>, mayShare: (interfaceId: Id<'interface'>) => boolean): Structured<T> {
  const before = memory.schema(baseId);
  return inTransaction(db, () => {
    const links = beforeChange(db, baseId, before, nowMs);
    const known = everyField(db, baseId);
    const { value, rewritten = [], everything = false, arrived = new Map() as Arrived, way = 'changed' } = work(db, new Date(nowMs).toISOString());
    needRoom(before, loadSchema(db, baseId));
    settleResults(db, baseId);
    settleApprovals(db, links, () => loadSchema(db, baseId), mayShare, way);
    oweRefill(db, baseId);
    const rewrites = { tables: [...rewritten, ...fillEditTimes(db, before, baseId)], blank: new Set([...blankFields(db, baseId, known)].filter((id) => !arrived.has(id))), arrived };
    // The tables as they are inside this transaction. The shared memory learns of them after the COMMIT.
    const hold = memory.inside(baseId, rewrites);
    if (!hold) return { value, touched: [...rewritten], rewrites, changes: [] };
    const stage = new Stage(db, hold, nowMs);
    const start = affectedFields(everything ? null : before, stage.schema);
    for (const id of arrived.keys()) start.delete(id);
    // Cells that were converted can change what others show, although their field looks the same.
    for (const tableId of rewritten) for (const field of stage.schema.tables.get(tableId)?.fields ?? []) for (const { fieldId } of planOf(stage.schema).graph.neededBy.get(field.id) ?? []) start.add(fieldId);
    recalculateFields(stage, start);
    const changes = stage.changes();
    saveRecords(stage, changes);
    const touched = [...new Set([...rewritten, ...tablesOf(stage.schema, arrived.keys()), ...changes.map((change) => change.tableId)])];
    noteStructure(db, touched);
    return { value, touched, rewrites, changes };
  });
}
const tablesOf = (schema: BaseSchema, fields: Iterable<Id<'field'>>): Id<'table'>[] => [...fields].flatMap((id) => schema.fields.get(id)?.tableId ?? []);

/** A base that has too many already may still be changed, as long as it doesn't get more. */
function needRoom(before: BaseSchema | null, after: BaseSchema | null): void {
  const count = (schema: BaseSchema | null): [number, number] => { const all = [...schema?.fields.values() ?? []]; return [all.length, all.filter(({ type }) => COMPUTED_TYPES.has(type)).length]; };
  const [[fieldsBefore, computedBefore], [fields, computed]] = [count(before), count(after)];
  if ((fields > BASE_LIMITS.fields && fields > fieldsBefore) || (computed > BASE_LIMITS.computed && computed > computedBefore)) throw new AppError('conflict', TOO_MANY_FIELDS);
}

/** Also those in the trash. */
const everyField = (db: Database, baseId: Id<'base'>): Set<unknown> =>
  new Set(prepared(db, 'SELECT f.id FROM fields f JOIN tables t ON t.id = f.table_id WHERE t.base_id = ?').all(baseId).map((row) => row['id']));
/** Fields made since then in which no record has a value. */
function blankFields(db: Database, baseId: Id<'base'>, known: ReadonlySet<unknown>): Set<Id<'field'>> {
  const made = [...loadSchema(db, baseId)?.fields.values() ?? []].filter(({ id }) => !known.has(id));
  return new Set(made.filter((field) => {
    // Filled from the history when they are made.
    if (field.type === 'modifiedTime' || field.type === 'modifiedBy') return false;
    return field.type !== 'link' || !prepared(db, 'SELECT 1 FROM links WHERE link_field_id = ? LIMIT 1').get(sideOf(field).owner);
  }).map(({ id }) => id));
}

/** A new formula asks when a field was last edited. Until now nobody kept that, but the history knows it as far back as it goes. Returns the tables. */
function fillEditTimes(db: Database, before: BaseSchema | null, baseId: Id<'base'>): Id<'table'>[] {
  const schema = loadSchema(db, baseId);
  if (!schema) return [];
  const known = before ? planOf(before).timed : new Set<string>();
  const filled = new Set<Id<'table'>>();
  for (const fieldId of planOf(schema).timed) {
    const tableId = schema.fields.get(fieldId)?.tableId;
    if (known.has(fieldId) || !tableId) continue;
    prepared(db, `UPDATE records SET edited_at = json_patch(coalesce(edited_at, '{}'), json_object(?1, e.at))
      FROM (SELECT record_id, max(at) AS at FROM events WHERE table_id = ?2 AND json_type(changes, '$.' || ?1) IS NOT NULL GROUP BY record_id) e
      WHERE records.id = e.record_id AND records.table_id = ?2`).run(fieldId, tableId);
    filled.add(tableId);
  }
  return [...filled];
}

/** The type of a result follows from the formula and the fields it reads. In the order of the plan one round is enough. */
function settleResults(db: Database, baseId: Id<'base'>): void {
  const schema = loadSchema(db, baseId);
  if (!schema) return;
  const fields = new Map<Id<'field'>, Field>(schema.fields);
  for (const id of planOf(schema).order) {
    const field = fields.get(id);
    if (field?.type !== 'formula' && field?.type !== 'rollup') continue;
    let result = field.options.result;
    // A formula that no longer works keeps its type, so filters on it survive until someone repairs it.
    try { ({ result } = compileField(field, (one) => fields.get(one))); } catch (error) { if (!(error instanceof FormulaSyntaxError)) throw error; }
    if (result === field.options.result) continue;
    const settled = { ...field, options: { ...field.options, result } } as Field;
    prepared(db, 'UPDATE fields SET options = ? WHERE id = ?').run(JSON.stringify(settled.options), id);
    fields.set(id, settled);
  }
}
