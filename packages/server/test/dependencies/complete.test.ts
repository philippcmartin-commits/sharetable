import { expect, it } from 'vitest';
import { FIELD_OPTIONS, automationDefinitionSchema, extensionUseSchema, newId, pageConfigSchema, sourcesIn, viewConfigSchema } from '@toastable/shared';
import type { ExtensionUse, Field, Id, PageConfig, ViewConfig } from '@toastable/shared';
import { automationUses } from '../../src/data/dependencies/automations.ts';
import { webOf } from '../../src/data/dependencies/fields.ts';
import { rolesInExtension, rolesInPage, rolesInView } from '../../src/data/dependencies/looks.ts';
import type { Asking } from '../../src/data/dependencies/uses.ts';
import type { BaseSchema } from '../../src/data/memory/schema.ts';
import { office } from '../automationApi/office.ts';
import { samplesOf, withFields } from './samples.ts';

/*
 * These tests fail when something new can name a field and "Show dependencies" doesn't know it. Then the matching file in `src/data/dependencies` has to
 * learn it, or the column belongs in the second list here, with the reason.
 */
const USES = [
  'extension_places.config', 'automation_versions.definition', 'automations.draft', 'field_rules.field_id', 'fields.options', 'form_links.form', 'pages.draft', 'pages.published',
  'record_rules.records', 'sync_fields.field_id', 'sync_fields.source_field_id', 'sync_names.field_id', 'sync_names.names_field_id', 'syncs.conditions', 'tables.primary_field_id', 'views.config',
];
/** What people put into records, and what once happened. Nothing there works differently without the field. */
const NO_USES: Record<string, string> = {
  'records.cells': 'content', 'records.computed': 'content', 'records.edited_at': 'when a cell was changed', 'links.link_field_id': 'content', 'attachments.field_id': 'content', 'fields.default_value': 'names options and people, never fields',
  'events.changes': 'history', 'events.after': 'history', 'events.link_names': 'history', 'events.subject': 'history', 'events.cause': 'history', 'audit_log.details': 'history', 'runs.trigger_data': 'history', 'runs.cause': 'history',
  'sync_names_targets.field_id': 'notes about records, for a link that is in sync_names', 'sync_names_links.field_id': 'the same',
  'sync_log.source_field_id': 'history', 'sync_log.field_id': 'history', 'arrival_reports.report': 'history', 'notifications.field_id': 'news about a record',
  'exports.field_ids': 'one file, made once', 'idempotency_keys.answer': 'one request', 'account_links.group_ids': 'no fields', 'custom_roles.permissions': 'no fields', 'api_token_tables.rights': 'no fields', 'network.names': 'no fields', 'network.door': 'no fields', 'sso_providers.domains': 'no fields', 'sso_starts.proven': 'no fields',
  'extensions.files': 'code, which gets its fields from the place', 'extension_versions.files': 'code', 'extension_versions.manifest': 'keys of its own instead of fields',
};
it('everything in the database that can hold a field is known here', async () => {
  const { db } = await office();
  const found = db.prepare("SELECT name, sql FROM sqlite_schema WHERE type = 'table'").all().flatMap(({ name: table, sql }) => db.prepare('SELECT name FROM pragma_table_xinfo(?)').all(String(table))
    .map(({ name }) => String(name)).filter((column) => column.includes('field') || String(sql).includes(`json_valid(${column})`)).map((column) => `${table}.${column}`));
  expect(found.sort()).toEqual([...USES, ...Object.keys(NO_USES)].sort());
});

/** Fields of an example that nothing is said about. */
function forgotten<T>(samples: readonly T[], rolesIn: (sample: T) => { of(id: Id<'field'>): readonly string[] }, mayMiss: (sample: T) => readonly string[] = () => []): string[] {
  const all = samples.map((one) => withFields(one));
  expect(all.some(({ ids }) => ids.length > 0)).toBe(true);
  return all.flatMap(({ sample, ids }) => { const roles = rolesIn(sample); return ids.filter((id) => roles.of(id).length === 0 && !mayMiss(sample).includes(id)).map((id) => `${id} in ${JSON.stringify(sample)}`); });
}
it('every place for a field in a view, except a column that is merely shown', () => {
  const columns = (config: ViewConfig): string[] => (config.type === 'form' ? [] : config.fields.map(({ fieldId }) => fieldId));
  expect(forgotten(samplesOf(viewConfigSchema) as ViewConfig[], rolesInView, columns)).toEqual([]);
});
it('every place for a field on a page and in an extension', () => {
  // Where a field stands in an open record is no second use: a page is refused if it isn't in the list of fields too, and there it is known.
  const inRows = (sources: readonly { rows?: string[][] | undefined }[]): string[] => sources.flatMap(({ rows = [] }) => rows.flat());
  expect(forgotten(samplesOf(pageConfigSchema) as PageConfig[], rolesInPage, (page) => inRows(sourcesIn(page).map(({ source }) => source)))).toEqual([]);
  expect(forgotten(samplesOf(extensionUseSchema) as ExtensionUse[], rolesInExtension, ({ sources }) => inRows(sources.map(({ source }) => source)))).toEqual([]);
});
it('every place for a field in the settings of another field', () => {
  const rolesIn = (content: Pick<Field, 'type' | 'options'>) => {
    const field = { id: newId('field'), tableId: newId('table'), name: 'A', description: '', ...content } as Field;
    const threads = webOf({ fields: new Map([[field.id, field]]), tables: new Map() } as unknown as BaseSchema, []).makes.get(field.id);
    return { of: (id: Id<'field'>) => [...threads?.get(id) ?? []] };
  };
  expect(forgotten(Object.entries(FIELD_OPTIONS).flatMap(([type, options]) => samplesOf(options).map((one) => ({ type, options: one }) as Pick<Field, 'type' | 'options'>)), rolesIn)).toEqual([]);
  expect(forgotten([{ type: 'formula', options: { formula: '{<field>} + SUM({<field>}' } }] as Pick<Field, 'type' | 'options'>[], rolesIn), 'also with a mistake in the formula').toEqual([]);
});
it('every place for a field in an automation', async () => {
  const o = await office();
  const { id } = await o.must('ada', 'POST', o.all, { name: 'A' });
  const { store } = o.running.parts;
  const save = o.db.prepare('UPDATE automations SET draft = ? WHERE id = ?');
  expect(forgotten(samplesOf(automationDefinitionSchema), (draft) => {
    save.run(JSON.stringify(draft), id);
    const wanted = new Set(JSON.stringify(draft).match(/fld\w{14}/g) as Id<'field'>[]);
    const asking = { db: o.db, schema: store.memory.schema(o.base as Id<'base'>), may: () => true } as unknown as Asking;
    const uses = automationUses(asking, wanted);
    return { of: (fieldId) => uses.flatMap(({ fieldId: found, item }) => (found === fieldId && item?.kind === 'automation' ? item.spots.map(({ role }) => role) : [])) };
  })).toEqual([]);
});
