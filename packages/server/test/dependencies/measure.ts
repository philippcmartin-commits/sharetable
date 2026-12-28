/**
 * Not a test. Times "Show dependencies" in a large base: node packages/server/test/dependencies/measure.ts
 * 500 fields in 5 tables, 300 views with every column in them, 200 automations with a script, 100 pages with a draft.
 */
import { newId, pageConfigSchema, viewConfigSchema } from '@sharetable/shared';
import type { FilterGroup, Id, Permission, TableAccess } from '@sharetable/shared';
import { readDependencies } from '../../src/data/dependencies/read.ts';
import type { Gate } from '../../src/data/gate.ts';
import { RecordStore } from '../../src/data/records/store.ts';
import { inTransaction, openDatabase } from '../../src/db/open.ts';

const [base, workspace, portal, ada] = [newId('base'), newId('workspace'), newId('interface'), newId('user')];
const tables = Array.from({ length: 5 }, () => ({ id: newId('table'), fields: Array.from({ length: 100 }, () => newId('field')) }));
const [first] = tables as [(typeof tables)[number]];
/** `busy` is used by nearly everything, `alone` by nothing. */
const [busy, alone] = [first.fields[1], first.fields[99]] as [Id<'field'>, Id<'field'>];
const db = openDatabase(':memory:');
const store = new RecordStore({ db, clock: Date.now, recalculate: () => {}, maxRecordsInMemory: 1000, onListenerError: console.error });
const when = (fieldId: Id<'field'>): FilterGroup => ({ match: 'all', items: [{ fieldId, operator: 'gt', value: 1 }] });
const inTable = (index: number) => tables[index % tables.length] as (typeof tables)[number];
/** Every second thing uses the busy field, if it stands in its table. */
const oneOf = ({ fields }: (typeof tables)[number], index: number): Id<'field'> => (fields.includes(busy) && index % 2 === 0 ? busy : fields[2 + (index % 90)] as Id<'field'>);

inTransaction(db, () => {
  const at = '2026-12-01T00:00:00.000Z';
  db.prepare("INSERT INTO workspaces (id, name, position, created_at) VALUES (?, 'W', 1, ?)").run(workspace, at);
  db.prepare("INSERT INTO bases (id, workspace_id, name, time_zone, position, created_at) VALUES (?, ?, 'B', 'UTC', 1, ?)").run(base, workspace, at);
  db.prepare("INSERT INTO interfaces (id, base_id, name, position, created_at) VALUES (?, ?, 'I', 1, ?)").run(portal, base, at);
  tables.forEach(({ id, fields }, place) => {
    db.prepare('INSERT INTO tables (id, base_id, name, primary_field_id, position, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, base, `Table ${place}`, fields[0] ?? null, place, at);
    fields.forEach((field, index) => {
      const isFormula = index % 3 === 0 && index > 0;
      db.prepare('INSERT INTO fields (id, table_id, name, type, options, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(field, id, `Field ${index}`, isFormula ? 'formula' : index === 0 ? 'text' : 'number',
        JSON.stringify(isFormula ? { formula: `IF({${fields[1]}} > 1, {${fields[index - 1]}} * 2, 0)`, timeZone: 'UTC' } : index === 0 ? {} : { precision: 0 }), index, at);
    });
  });
  for (let index = 0; index < 300; index += 1) {
    const table = inTable(index);
    const config = viewConfigSchema.parse({ type: 'grid', filter: when(oneOf(table, index)), sort: [{ fieldId: oneOf(table, index + 1), direction: 'asc' }], color: null, group: [], rowHeight: 'short', fields: table.fields.map((fieldId) => ({ fieldId, hidden: false, width: 200 })) });
    db.prepare('INSERT INTO views (id, table_id, name, type, config, position, created_at) VALUES (?, ?, ?, \'grid\', ?, ?, ?)').run(newId('view'), table.id, `View ${index}`, JSON.stringify(config), index, at);
  }
  for (let index = 0; index < 200; index += 1) {
    const [table, id] = [inTable(index), newId('automation')];
    const draft = JSON.stringify({ trigger: { type: 'recordMatches', tableId: table.id, filter: when(oneOf(table, index)) }, steps: [
      { id: newId('step'), type: 'updateRecord', description: '', tableId: table.id, recordId: { k: 'ref', from: 'trigger', path: ['id'] }, fields: { [oneOf(table, index + 1)]: { k: 'value', value: 1 } } },
      { id: newId('step'), type: 'runScript', description: '', code: `${'// What this does is explained here.\n'.repeat(150)}record.getCellValue('Field ${index % 100}')`, inputs: {}, secretNames: [], outputs: [] },
    ] });
    db.prepare("INSERT INTO automations (id, base_id, name, position, draft, revision, state, created_at, live_version) VALUES (?, ?, ?, ?, ?, 1, 'on', ?, NULL)").run(id, base, `Automation ${index}`, index, `${draft} `, at);
    db.prepare("INSERT INTO automation_versions (automation_id, version, definition, kind, created_at) VALUES (?, 1, ?, 'published', ?)").run(id, draft, at);
    db.prepare('UPDATE automations SET live_version = 1 WHERE id = ?').run(id);
  }
  for (let index = 0; index < 100; index += 1) {
    const table = inTable(index);
    const page = pageConfigSchema.parse({ type: 'list', layout: { as: 'grid', group: [], rowHeight: 'short' }, userFilters: [], buttons: [], source: {
      tableId: table.id, filter: when(oneOf(table, index)), sort: [], fields: table.fields.slice(0, 95).map((fieldId) => ({ fieldId, editable: false })), allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null } });
    db.prepare('INSERT INTO pages (id, interface_id, name, position, draft, published, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(newId('page'), portal, `Page ${index}`, index, JSON.stringify({ ...page, description: 'Next' }), JSON.stringify(page), at);
  }
});

const personWith = (permissions: ReadonlySet<Permission>) => {
  const accesses = new Map(tables.map(({ id, fields }) => [id as Id<'table'>, { tableId: id, permissions, fields: new Map(fields.map((field) => [field, 'readOnly' as const])), recordFilters: null } as unknown as TableAccess]));
  const gate = { actor: { kind: 'user', userId: ada, sessionId: newId('session') }, door: { via: 'base' }, userId: ada, usersInMyGroups: new Set([ada]), readOnly: false, cause: { userId: ada, via: 'app' }, table: (id: Id<'table'>) => accesses.get(id), mayName: () => true, knowsPeople: () => true, through: () => gate } as unknown as Gate;
  return { gate, may: (permission: Permission) => permissions.has(permission) };
};
const people = { 'whoever may do everything': personWith(new Set<Permission>(['record.read', 'schema.manage', 'interface.edit', 'automation.edit', 'access.manage', 'form.publishLink'])), 'a reader': personWith(new Set<Permission>(['record.read'])) };
for (const [who, person] of Object.entries(people)) for (const [what, field] of Object.entries({ 'used by nearly everything': busy, 'used by next to nothing': alone })) {
  const times = Array.from({ length: 25 }, () => { const start = performance.now(); readDependencies({ store }, person, base, field); return performance.now() - start; });
  const { usedBy } = readDependencies({ store }, person, base, field);
  const sorted = times.slice(1).sort((a, b) => a - b);
  console.log(`${who}, a field ${what} (${usedBy.count} lines): first ${times[0]?.toFixed(0)} ms, then ${sorted[12]?.toFixed(0)} ms, slowest ${sorted.at(-1)?.toFixed(0)} ms`);
}
