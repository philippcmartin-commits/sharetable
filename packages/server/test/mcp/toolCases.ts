import type { ToolName } from '../../src/mcp/toolRoutes.ts';
import type { Things } from '../everyRoute/cast.ts';

type Asked = [method: string, path: string, body?: unknown];
/** One call of each tool, and the requests that do the same by hand. The first of these that is refused decides what the tool has to say. */
export interface ToolCase { args(t: Things): object; byHand(t: Things): Asked[] }

const inBase = (t: Things) => ({ base_id: t.base });
const inTable = (t: Things) => ({ ...inBase(t), table_id: t.table });
const ofRecord = (t: Things) => ({ ...inTable(t), record_id: t.record });
const ofPage = (t: Things) => ({ ...inBase(t), interface_id: t.portal, page_id: t.pages.start });
const pagePath = (t: Things) => `/bases/${t.base}/interfaces/${t.portal}/pages/${t.pages.start}`;
const automationPath = (t: Things) => `/bases/${t.base}/automations/${t.automation}`;
const readBase = (t: Things): Asked => ['GET', `/bases/${t.base}`];
const EMPTY = { trigger: { type: null }, steps: [] };
const OVERVIEW = { type: 'overview', text: 'Hello', pageIds: [] };
const GRID = { type: 'grid', filter: null, sort: [], fields: [], color: null, group: [], rowHeight: 'short' };
const question = (fieldId: string) => ({ fieldId, required: false, showIf: null, linkChoices: null });

export const TOOL_CASES: Record<ToolName, ToolCase> = {
  list_bases: { args: () => ({}), byHand: () => [['GET', '/workspaces']] },
  describe_base: { args: inBase, byHand: (t) => [readBase(t)] },
  list_people: { args: inBase, byHand: (t) => [['GET', `/bases/${t.base}/people`]] },
  query_records: { args: inTable, byHand: (t) => [['POST', `${t.inTable}/records/query`, {}]] },
  read_record: { args: ofRecord, byHand: (t) => [['GET', `${t.inTable}/records/${t.record}`], ['GET', `${t.inTable}/records/${t.record}/comments`]] },
  read_record_history: { args: ofRecord, byHand: (t) => [['GET', `${t.inTable}/records/${t.record}/history`]] },
  read_view: { args: (t) => ({ ...inTable(t), view_id: t.view }), byHand: (t) => [readBase(t)] },
  list_pages: { args: inBase, byHand: (t) => [['GET', `/bases/${t.base}/interfaces`]] },
  read_page: { args: ofPage, byHand: (t) => [['GET', `${pagePath(t)}/draft`]] },
  check_formula: { args: (t) => ({ ...inTable(t), formula: '1 + 1' }), byHand: (t) => [['POST', `${t.inTable}/formula`, { formula: '1 + 1' }]] },
  read_guide: { args: () => ({ topic: 'filters' }), byHand: () => [] },

  create_records: { args: (t) => ({ ...inTable(t), records: [{ fields: { [t.nameField]: 'New' } }] }), byHand: (t) => [['POST', `${t.inTable}/records`, { records: [{ fields: { [t.nameField]: 'New' } }] }]] },
  update_records: { args: (t) => ({ ...inTable(t), records: [{ id: t.record, fields: { [t.nameField]: 'New' } }] }), byHand: (t) => [['PATCH', `${t.inTable}/records`, { records: [{ id: t.record, fields: { [t.nameField]: 'New' } }] }]] },
  delete_records: { args: (t) => ({ ...inTable(t), record_ids: [t.record] }), byHand: (t) => [['POST', `${t.inTable}/records/delete`, { ids: [t.record] }]] },
  restore_records: { args: (t) => ({ ...inBase(t), record_ids: [t.goneRecord] }), byHand: (t) => [['POST', `/bases/${t.base}/trash/restore`, { ids: [t.goneRecord] }]] },
  add_comment: { args: (t) => ({ ...ofRecord(t), text: 'Hello' }), byHand: (t) => [['POST', `${t.inTable}/records/${t.record}/comments`, { text: 'Hello' }]] },

  create_table: { args: (t) => ({ ...inBase(t), name: 'New', fields: [{ name: 'Name', type: 'text' }] }), byHand: (t) => [['POST', `/bases/${t.base}/tables`, { name: 'New', fields: [{ name: 'Name', type: 'text', options: {} }] }]] },
  update_table: { args: (t) => ({ ...inTable(t), name: 'New' }), byHand: (t) => [['PATCH', t.inTable, { name: 'New' }]] },
  create_field: { args: (t) => ({ ...inTable(t), name: 'New', type: 'text' }), byHand: (t) => [['POST', `${t.inTable}/fields`, { name: 'New', type: 'text', options: {} }]] },
  update_field: { args: (t) => ({ ...inTable(t), field_id: t.nameField, name: 'New' }), byHand: (t) => [['PATCH', `${t.inTable}/fields/${t.nameField}`, { field: { name: 'New' } }]] },
  create_view: { args: (t) => ({ ...inTable(t), name: 'New', config: { type: 'grid' } }), byHand: (t) => [['POST', `${t.inTable}/views`, { name: 'New', config: GRID }]] },
  update_view: { args: (t) => ({ ...inTable(t), view_id: t.view, name: 'New' }), byHand: (t) => [['PUT', `${t.inTable}/views/${t.view}`, { name: 'New' }]] },
  create_form: {
    args: (t) => ({ ...inTable(t), name: 'New', form: { fields: [t.nameField] } }),
    byHand: (t) => [['POST', `${t.inTable}/views`, { name: 'New', config: { type: 'form', title: 'New', intro: '', thanks: '', fields: [question(t.nameField)] } }]],
  },
  update_form: { args: (t) => ({ ...inTable(t), view_id: t.form, name: 'New' }), byHand: (t) => [['PUT', `${t.inTable}/views/${t.form}`, { name: 'New' }]] },
  create_interface: { args: (t) => ({ ...inBase(t), name: 'New' }), byHand: (t) => [['POST', `/bases/${t.base}/interfaces`, { name: 'New' }]] },
  create_page: {
    args: (t) => ({ ...inBase(t), interface_id: t.portal, name: 'New', draft: { type: 'overview', text: 'Hello' } }),
    byHand: (t) => [['POST', `/bases/${t.base}/interfaces/${t.portal}/pages`, { name: 'New', draft: OVERVIEW }]],
  },
  update_page: { args: (t) => ({ ...ofPage(t), name: 'New', revision: '1' }), byHand: (t) => [['PATCH', pagePath(t), { name: 'New', ifRevision: '1' }]] },

  list_automations: { args: inBase, byHand: (t) => [['GET', `/bases/${t.base}/automations`]] },
  read_automation: { args: (t) => ({ ...inBase(t), automation_id: t.automation }), byHand: (t) => [['GET', automationPath(t)]] },
  create_automation: { args: (t) => ({ ...inBase(t), name: 'New', draft: EMPTY }), byHand: (t) => [['POST', `/bases/${t.base}/automations`, { name: 'New', draft: EMPTY }]] },
  update_automation: { args: (t) => ({ ...inBase(t), automation_id: t.automation, name: 'New', revision: 1 }), byHand: (t) => [['PATCH', automationPath(t), { name: 'New', ifRevision: 1 }]] },
  read_runs: { args: (t) => ({ ...inBase(t), run_id: t.run }), byHand: (t) => [['GET', `/bases/${t.base}/runs/${t.run}`]] },

  publish_page: { args: (t) => ({ ...ofPage(t), revision: '1' }), byHand: (t) => [['POST', `${pagePath(t)}/publish`, { ifRevision: '1' }]] },
  publish_automation: { args: (t) => ({ ...inBase(t), automation_id: t.automation, revision: 1 }), byHand: (t) => [['POST', `${automationPath(t)}/publish`, { ifRevision: 1 }]] },
  switch_automation: { args: (t) => ({ ...inBase(t), automation_id: t.automation, on: false }), byHand: (t) => [['POST', `${automationPath(t)}/state`, { on: false }]] },
};
