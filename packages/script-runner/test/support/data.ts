import type { FieldType, ScriptField, ScriptRecord, ScriptStart, ScriptTable } from '../../../shared/src/index.ts';
import { DEFAULT_SCRIPT_LIMITS } from '../../../shared/src/index.ts';

export const id = (prefix: string, name: string): string => `${prefix}${name.padEnd(14, '0')}`;
const field = (name: string, type: FieldType, options: unknown = {}): ScriptField => ({ id: id('fld', name) as `fld${string}`, name, description: '', type, options });
const choice = (name: string) => ({ id: id('sel', name), name, color: 'blue' });

export const STATES = [choice('Open'), choice('Done')];
/** Invented: a table of tasks and one of projects, linked with each other. */
export const TASKS: ScriptTable = {
  id: id('tbl', 'Tasks') as `tbl${string}`, name: 'Tasks', description: 'What is to do', url: 'http://localhost:4300/tasks', primaryFieldId: id('fld', 'Name') as `fld${string}`,
  fields: [
    field('Name', 'text'),
    field('Notes', 'longText', { rich: false }),
    field('Hours', 'number', { precision: 1, allowNegative: false }),
    field('Done', 'checkbox'),
    field('State', 'singleSelect', { options: STATES }),
    field('Tags', 'multiSelect', { options: STATES }),
    field('Due', 'date', { format: 'iso' }),
    field('Start', 'dateTime', { format: 'iso', hour12: false, timeZone: 'America/Mexico_City' }),
    field('Project', 'link', { tableId: id('tbl', 'Projects'), reverseFieldId: id('fld', 'Tasks'), side: 'from', single: true }),
    field('ProjectState', 'lookup', { linkFieldId: id('fld', 'Project'), targetFieldId: id('fld', 'PState'), filter: null }),
    field('Files', 'attachment'),
    field('Sum', 'formula', { formula: `{${id('fld', 'Hours')}} * 2`, result: 'number', timeZone: 'UTC' }),
    field('Number', 'autonumber'),
  ],
  views: [{ id: id('viw', 'All') as `viw${string}`, name: 'All tasks', type: 'grid', url: 'http://localhost:4300/tasks/all' }],
};
const PROJECTS: ScriptTable = {
  id: id('tbl', 'Projects') as `tbl${string}`, name: 'Projects', description: '', url: 'http://localhost:4300/projects', primaryFieldId: id('fld', 'PName') as `fld${string}`,
  fields: [field('PName', 'text'), field('PState', 'multiSelect', { options: STATES }), field('Tasks', 'link', { tableId: id('tbl', 'Tasks'), reverseFieldId: id('fld', 'Project'), side: 'to', single: false }),
    field('Count', 'count', { linkFieldId: id('fld', 'Tasks'), filter: null })],
  views: [],
};

export function record(name: string, cells: Record<string, unknown> = {}, strings: Record<string, string> = {}): ScriptRecord {
  const byId = (values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).map(([key, value]) => [id('fld', key), value]));
  return { id: id('rec', name) as `rec${string}`, name, cells: byId({ Name: name, ...cells }), strings: byId(strings) } as ScriptRecord;
}
export const startWith = (code: string, more: Partial<ScriptStart> = {}): ScriptStart => ({
  code, inputs: {}, secrets: {}, limits: { ...DEFAULT_SCRIPT_LIMITS, memoryMb: 64 },
  base: { id: id('app', 'Demo') as `app${string}`, name: 'Demo', timeZone: 'Europe/Berlin', tables: [TASKS, PROJECTS], people: [{ id: id('usr', 'Ana') as `usr${string}`, name: 'Ana Sample' }] }, ...more,
});
