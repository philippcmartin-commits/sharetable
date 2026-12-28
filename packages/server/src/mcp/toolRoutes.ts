import type { RouteName } from '@sharetable/shared';

/**
 * Which routes stand behind which tool. A tool reaches nothing else: `ask.ts` refuses it, and so does the compiler. Users, roles, rules, tokens,
 * exports, secrets, addresses for scripts and settings never come here, whatever an admin switches on. `test/mcp/toolRoutes.test.ts` has the list.
 */
export const TOOL_ROUTES = {
  list_bases: ['listWorkspaces'],
  describe_base: ['readBase', 'readBaseInstructions'],
  list_people: ['peopleInBase'],
  query_records: ['queryRecords', 'readBase'],
  read_record: ['readRecord', 'listComments', 'readBase'],
  read_record_history: ['recordHistory', 'readBase'],
  read_view: ['readBase'],
  list_pages: ['listInterfaces'],
  read_page: ['readPageDraft'],
  check_formula: ['checkFormula'],
  read_guide: [],

  create_records: ['createRecords', 'upsertRecords'],
  update_records: ['updateRecords'],
  delete_records: ['deleteRecords'],
  restore_records: ['restore'],
  add_comment: ['createComment'],

  create_table: ['createTable'],
  update_table: ['updateTable'],
  create_field: ['createField', 'readBase'],
  update_field: ['updateField', 'readBase'],
  create_view: ['createView', 'readBase'],
  update_view: ['updateView', 'readBase'],
  create_form: ['createView', 'readBase'],
  update_form: ['updateView', 'readBase'],
  create_interface: ['createInterface'],
  create_page: ['createPage', 'readBase'],
  update_page: ['updatePage', 'readPageDraft', 'readBase'],

  list_automations: ['listAutomations'],
  read_automation: ['readAutomation'],
  create_automation: ['createAutomation', 'readBase'],
  update_automation: ['updateAutomation', 'readBase'],
  read_runs: ['listRuns', 'readRun'],

  publish_page: ['publishPage'],
  publish_automation: ['publishAutomation'],
  switch_automation: ['switchAutomation'],
} as const satisfies Record<string, readonly RouteName[]>;
export type ToolName = keyof typeof TOOL_ROUTES;
export type RouteBehind<N extends ToolName> = (typeof TOOL_ROUTES)[N][number];

/** Routes that take tokens and still have no tool. A new route that takes tokens has to be in one of the two lists. */
export const WITHOUT_TOOL: Partial<Record<RouteName, string>> = {
  readOpenApi: 'It describes the API for programs. An AI gets the same from describe_base in less words.',
  readDependencies: 'The answer of update_field warns of what a change would break, and describe_base has the formulas, lookups and views. The whole list is for people, who go from one to the next in the app.',
  duplicateField: 'create_field makes one with the same settings, and update_records fills it. Copies of whole columns are for people, who see in the app what they get.',
  uploadAttachment: 'A file does not fit into the arguments of a tool.',
  readAttachment: 'A file does not fit into an answer. The record says its name, type and size.',
  commentVersions: 'What somebody has corrected is for people who want to know exactly.',
  clickButton: 'It starts an automation that is live, so its effects are those of a published automation and not of a changed record.',
  readClick: 'It belongs to clickButton.',
  testAutomation: 'A test changes real records and runs real scripts. A person should decide that in the app.',
};
