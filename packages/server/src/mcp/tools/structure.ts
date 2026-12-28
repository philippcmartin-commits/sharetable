import { AppError } from '@sharetable/shared';
import type { Ask } from '../ask.ts';
import { tool } from '../tool.ts';
import type { Arguments, Said, Tool } from '../tool.ts';
import { filledDefault, filledField, filledOptions } from './fieldOptions.ts';
import { withOptionIds } from './optionNames.ts';
import { tableFrom, viewFrom } from './reading.ts';
import { BASE, DESCRIPTION, FIELD_ID, NAME, ONCE, REVISION, TABLE, VIEW_ID, at, sent, withWarnings } from './shapes.ts';
import { filledForm, filledView } from './viewConfigs.ts';

const TYPE = { type: 'string', description: 'One of the types in read_guide "fields"' } as const;
const DEFAULT = { type: 'object', description: 'What new records begin with: {"is":"value","value":…}, {"is":"now"} for dates, {"is":"maker"} for people' } as const;
const PERSONAL = { type: 'boolean', default: false, description: 'Only your user sees it' } as const;
const CONFIG = { type: 'object', description: 'Begins with "type". Parts that you leave out are empty. read_guide "views" has all of them' } as const;
const FORM = { type: 'object', description: '{"title","intro","thanks","fields":[{"fieldId":"fld…","required":true}]}. Conditions and more: read_guide "forms"' } as const;

export const STRUCTURE_TOOLS: readonly Tool[] = [
  tool('create_table', {
    group: 'structure', needs: ['base_id', 'name', 'fields'],
    takes: { ...BASE, name: NAME, description: DESCRIPTION, fields: { type: 'array', items: { type: 'object' }, description: 'The first one names the records, so take a text for it' }, once: ONCE },
    description: 'Creates a table with fields and one grid view. Example for fields: '
      + '[{"name":"Name","type":"text"},{"name":"Status","type":"singleSelect","options":{"options":["Open","Done"]}},{"name":"Client","type":"link","options":{"tableId":"tbl…"}}]. '
      + 'A link also makes the field for the way back in the other table. '
      + 'Create the tables that others link to first. Types and options: read_guide "fields".',
    async run(ask, args) {
      const fields = (args['fields'] as unknown[]).map(filledField);
      const { id, fieldIds, viewId, ...rest } = await ask('createTable', { params: at(args), once: args['once'], body: sent({ name: args['name'], description: args['description'], fields }) });
      return withWarnings('Created.', rest, { id, fieldIds, viewId });
    },
  }),
  tool('update_table', {
    group: 'structure', needs: ['base_id', 'table_id'], takes: { ...TABLE, name: NAME, description: DESCRIPTION, primary_field_id: { ...FIELD_ID, description: 'The field that names the records' } },
    description: 'Renames or describes a table, or chooses the field that names its records.',
    async run(ask, args) { return withWarnings('Saved.', await ask('updateTable', { params: at(args), body: sent({ name: args['name'], description: args['description'], primaryFieldId: args['primary_field_id'] }) })); },
  }),
  tool('create_field', {
    group: 'structure', needs: ['base_id', 'table_id', 'name', 'type'], takes: { ...TABLE, name: NAME, type: TYPE, options: { type: 'object' }, default: DEFAULT, description: DESCRIPTION },
    description: 'Adds a field. Example: type "formula", options {"formula":"{Price} * {Count}"}. Look at read_guide "fields" for the options of each type, and try a formula with check_formula first.',
    async run(ask, args) {
      const options = filledOptions(args['type'], await withOptionIds(ask, args, args['options']));
      const { id, ...rest } = await ask('createField', { params: at(args), body: sent({ name: args['name'], type: args['type'], description: args['description'], options, default: filledDefault(args['default'], options) }) });
      return withWarnings('Created.', rest, { id });
    },
  }),
  tool('update_field', {
    group: 'structure', needs: ['base_id', 'table_id', 'field_id'],
    takes: {
      ...TABLE, field_id: FIELD_ID, name: NAME, description: DESCRIPTION, type: TYPE,
      options: { type: 'object', description: 'What you leave out stays. The list of a select is replaced as a whole; what you name again keeps its records' },
      default: { description: `${DEFAULT.description}. null: nothing. Records that are there stay as they are` },
      dry_run: { type: 'boolean', description: 'Saves nothing and says which cells would lose something' },
    },
    description: 'Changes a field. A change that takes something away from cells is refused: your user can do it in the app, where they see what gets lost.',
    async run(ask, args) {
      const params = at(args);
      const isAboutContent = args['type'] !== undefined || args['options'] !== undefined;
      const before = isAboutContent || args['default'] ? (await tableFrom(ask, args)).fields.find(({ id }) => id === args['field_id']) : undefined;
      if ((isAboutContent || args['default']) && !before) throw new AppError('notFound', 'This field does not exist', { path: ['field_id'] });
      const type = args['type'] ?? before?.type;
      const options = filledOptions(type, await withOptionIds(ask, args, args['options']), before);
      const field = sent({ name: args['name'], description: args['description'], default: filledDefault(args['default'], options), ...(isAboutContent ? { type, options } : {}) });
      const { problems, problemCount, ...rest } = await ask('updateField', { params, body: sent({ field, dryRun: args['dry_run'] }) });
      return withWarnings(args['dry_run'] === true ? `Nothing is saved. ${problemCount} cells would lose something.` : 'Saved.', rest, problemCount > 0 ? { problems } : {});
    },
  }),
  tool('create_view', {
    group: 'structure', needs: ['base_id', 'table_id', 'name', 'config'], takes: { ...TABLE, name: NAME, config: CONFIG, personal: PERSONAL },
    description: 'Creates a grid, kanban, calendar, gallery or timeline. '
      + 'Example for config: {"type":"kanban","stackFieldId":"fld…","filter":{"match":"all","items":[{"fieldId":"fld…","operator":"isNotEmpty"}]}}. In views, fields are always named by "fieldId".',
    async run(ask, args) {
      const config = await withOptionIds(ask, args, filledView(args['config'] as Record<string, unknown>));
      return { note: 'Created.', data: await ask('createView', { params: at(args), body: sent({ name: args['name'], personal: args['personal'], config }) }) };
    },
  }),
  tool('update_view', {
    group: 'structure', needs: ['base_id', 'table_id', 'view_id'], takes: { ...TABLE, view_id: VIEW_ID, name: NAME, config: { type: 'object', description: 'Only the parts that change, each one whole' }, revision: REVISION },
    description: 'Changes a view. Call read_view before. Everybody who uses it sees the change at once, and automations can depend on it.',
    async run(ask, args) { return saveView(ask, args, args['config'] as Record<string, unknown> | undefined); },
  }),
  tool('create_form', {
    group: 'structure', needs: ['base_id', 'table_id', 'name', 'form'], takes: { ...TABLE, name: NAME, form: FORM, personal: PERSONAL },
    description: 'Creates a form that fills this table. Members of the base can fill it in at once. Only a person can make a public link to it, in the app.',
    async run(ask, args) {
      const { type: _, ...form } = args['form'] as Record<string, unknown>;
      const config = await withOptionIds(ask, args, filledView({ title: args['name'], ...form, type: 'form' }));
      return { note: 'Created.', data: await ask('createView', { params: at(args), body: sent({ name: args['name'], personal: args['personal'], config }) }) };
    },
  }),
  tool('update_form', {
    group: 'structure', needs: ['base_id', 'table_id', 'view_id'], takes: { ...TABLE, view_id: VIEW_ID, name: NAME, form: { type: 'object', description: 'Only the parts that change, each one whole' }, revision: REVISION },
    description: 'Changes a form. Call read_view before. A public link keeps showing the form as it was when a person last published it.',
    async run(ask, args) { return saveView(ask, args, args['form'] === undefined ? undefined : filledForm({ ...args['form'] as Record<string, unknown>, type: 'form' })); },
  }),
];

async function saveView(ask: Ask<'updateView' | 'readBase'>, args: Arguments, config: Record<string, unknown> | undefined): Promise<Said> {
  const before = viewFrom(await tableFrom(ask, args), args['view_id']);
  await ask('updateView', { params: at(args), body: sent({ name: args['name'], config: config && await withOptionIds(ask, args, filledView(config, before.config)), ifRevision: args['revision'] ?? before.revision }) });
  return { note: 'Saved.' };
}
