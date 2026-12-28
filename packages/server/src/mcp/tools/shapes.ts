import type { Said, Shape } from '../tool.ts';

/** Arguments that several tools take. Short, because they stand in the list many times. */
const id = (start: string): Shape => ({ type: 'string', description: `${start}…` });
export const BASE = { base_id: id('app') };
export const TABLE = { ...BASE, table_id: id('tbl') };
export const RECORD = { ...TABLE, record_id: id('rec') };
export const PAGE = { ...BASE, interface_id: id('itf'), page_id: id('pag') };
export const AUTOMATION = { ...BASE, automation_id: id('wfl') };
export const VIEW_ID = id('viw');
export const FIELD_ID = id('fld');
export const NAME: Shape = { type: 'string' };
export const REVISION: Shape = { type: 'string', description: 'From your last reading. If somebody changed it since then, nothing is saved' };
export const ONCE: Shape = { type: 'string', maxLength: 200, description: 'Any text of your own for this one call. Send the same text if you repeat the call because no answer came: then it is done only once' };
export const DESCRIPTION: Shape = { type: 'string', description: 'What it is for, for people' };
export const texts = (description: string): Shape => ({ type: 'array', items: { type: 'string' }, description });
export const CELLS: Shape = { type: 'object', description: 'By field name or ID. Select: option name. Link: list of record IDs. Date: "2026-03-31". See read_guide "cells"' };
export const FILTER: Shape = {
  type: 'object',
  description: 'For example {"match":"all","items":[{"field":"Status","operator":"is","value":"Open"},{"field":"Hours","operator":"gt","value":5}]}. Operators of each field type and dates: read_guide "filters"',
};
/** The parts of an ID in the path. */
export const at = (args: Readonly<Record<string, unknown>>): Record<string, unknown> => ({
  baseId: args['base_id'], tableId: args['table_id'], recordId: args['record_id'], fieldId: args['field_id'], viewId: args['view_id'],
  interfaceId: args['interface_id'], pageId: args['page_id'], automationId: args['automation_id'], runId: args['run_id'],
});
/** Only what was sent, so that everything else stays as it is. */
export const sent = (values: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
/** What others may learn by a change. An AI should not keep that to itself. */
export const withWarnings = (note: string, { warnings }: { warnings: string[] }, data: Record<string, unknown> = {}): Said => {
  const all = { ...data, ...(warnings.length > 0 ? { warnings } : {}) };
  return { note: warnings.length > 0 ? `${note} Tell your user what "warnings" says.` : note, ...(Object.keys(all).length > 0 ? { data: all } : {}) };
};
