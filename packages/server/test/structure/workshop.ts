import { fieldInputSchema, ROUTES, viewInputSchema } from '@sharetable/shared';
import type { Actor, BodyInput, BodyOf, FieldInput, Id, StoredCell } from '@sharetable/shared';
import { recalculate, recalculateFields } from '../../src/data/calculation/recalculate.ts';
import { Memory } from '../../src/data/memory/memory.ts';
import { Stage } from '../../src/data/memory/stage.ts';
import { RecordStore } from '../../src/data/records/store.ts';
import { createRecords, deleteRecords, updateRecords } from '../../src/data/records/write.ts';
import * as structure from '../../src/data/structure/index.ts';
import type { Builder } from '../../src/data/structure/index.ts';
import { createWorld, NOW, signedIn } from '../access/world.ts';

type FieldId = Id<'field'>; type TableId = Id<'table'>; type RecordId = Id<'record'>;
export const input = (name: string, type: string, options: unknown = {}, description = ''): FieldInput => fieldInputSchema.parse({ name, type, options, description });
export const view = (config: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => viewInputSchema.parse({
  name: 'View', config: config['type'] === 'form' ? config : { type: 'grid', filter: null, sort: [], fields: [], color: null, ...((config['type'] ?? 'grid') === 'grid' ? { group: [], rowHeight: 'short' } : {}), ...config }, ...more,
});

/** Real access rules, records and recalculation. Everyone acts through the same functions as the routes. */
export function workshop() {
  const world = createWorld();
  const clock = { ms: Date.parse(NOW) };
  const store = new RecordStore({ db: world.db, clock: () => clock.ms, recalculate, maxRecordsInMemory: 100_000, onListenerError: (error) => { throw error; } });
  const context = { db: world.db, store, clock: () => clock.ms };
  const ws = world.workspace();
  const base = world.base(ws);
  const owner = world.user();
  world.grant(owner, ws, 'owner');

  const as = (who: Id<'user'> | Actor = owner): Builder => {
    const actor = typeof who === 'string' ? signedIn(who) : who;
    return {
      gate: world.service.createGate(actor, { via: 'base' }, 'app'),
      may: (permission, scope) => world.service.can(actor, permission, scope).allowed,
      mayInTrash: (permission, scope) => world.service.canInTrash(actor, permission, scope),
    };
  };
  const table = (name: string, ...fields: FieldInput[]) => structure.createTable(context, as(), base.id, { name, description: '', fields: fields.length > 0 ? fields : [input('Name', 'text')] } as BodyOf<'createTable'>);
  const field = (tableId: TableId, one: FieldInput, who = as()) => structure.createField(context, who, { baseId: base.id, tableId }, one);
  /** The whole field, whatever it costs. `update` is the same with only what the request says. */
  const change = (tableId: TableId, fieldId: FieldId, one: FieldInput, dryRun = false, who = as()) => update(tableId, fieldId, { field: one, dryRun, acceptLoss: true }, who);
  const update = (tableId: TableId, fieldId: FieldId, request: BodyInput<'updateField'>, who = as()) => structure.updateField(context, who, { baseId: base.id, tableId, fieldId }, ROUTES.updateField.body.parse(request));
  const removeField = (tableId: TableId, fieldId: FieldId, who = as()) => structure.removeField(context, who, { baseId: base.id, tableId, fieldId });
  const add = (tableId: TableId, fields: Record<FieldId, unknown> = {}): RecordId => createRecords(store, as().gate, { tableId, records: [{ fields }] }).records[0]!.id;
  const set = (tableId: TableId, id: RecordId, fields: Record<FieldId, unknown>) => updateRecords(store, as().gate, { tableId, records: [{ id, fields }] });
  const remove = (tableId: TableId, ...ids: RecordId[]) => deleteRecords(store, as().gate, { tableId, ids });
  const schema = () => store.memory.schema(base.id)!;
  const fieldNamed = (tableId: TableId, name: string) => { const found = schema().tables.get(tableId)?.fields.find((one) => one.name === name); if (!found) throw new Error(`No field ${name}`); return found; };
  const cell = (tableId: TableId, id: RecordId, fieldId: FieldId): StoredCell => {
    const hold = store.memory.hold(base.id)!;
    try { return hold.table(tableId)?.get(id)?.cells[fieldId] ?? null; } finally { hold.release(); }
  };
  /** The memory shows what the database has, and every computed cell is right. */
  const wrong = (): string[] => {
    const problems: string[] = [];
    const [kept, fresh] = [store.memory.hold(base.id)!, new Memory(world.db, Infinity).hold(base.id)!];
    for (const id of fresh.schema.tables.keys()) {
      const [a, b] = [kept, fresh].map((hold) => JSON.stringify([...hold.table(id)!.values()].map((record) => [record.id, record.revision, Object.entries(record.cells).filter(([, value]) => value !== null).sort()]).sort()));
      if (a !== b) problems.push(`memory differs from database in ${id}: ${a} / ${b}`);
    }
    const stage = new Stage(world.db, fresh, clock.ms);
    recalculateFields(stage, [...stage.schema.fields.values()].filter((one) => ['formula', 'lookup', 'rollup', 'count'].includes(one.type)).map((one) => one.id));
    kept.release();
    return [...problems, ...stage.changes().flatMap(({ id, after, before, fieldIds }) => [...fieldIds].map((one) => `${id} ${one}: ${JSON.stringify(before?.cells[one])} should be ${JSON.stringify(after.cells[one])}`))];
  };
  return { ...world, clock, store, context, ws, base, owner, as, table, field, change, update, removeField, add, set, remove, schema, fieldNamed, cell, wrong };
}
export type Workshop = ReturnType<typeof workshop>;
