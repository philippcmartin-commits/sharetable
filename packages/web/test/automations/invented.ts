import type { AutomationDraft, AutomationView, BaseDescription, DraftStep, DraftTrigger, FieldDescription, Id } from '@sharetable/shared';

/** An invented base: projects that belong to clients. */
const field = (tableId: string, id: string, name: string, type: string, options: unknown = {}) =>
  ({ id, tableId, name, description: '', type, options, access: 'editable', revision: 'r' }) as unknown as FieldDescription;
const table = (id: string, name: string, fields: FieldDescription[]) => ({ id, name, description: '', permissions: [], primaryFieldId: fields[0]?.id ?? null, fields,
  views: [] }) as unknown as BaseDescription['tables'][number];
export const PROJECTS = 'tblProjects' as Id<'table'>;
export const CLIENTS = 'tblClients' as Id<'table'>;
export const base: BaseDescription = {
  id: 'appOne', name: 'Productions', timeZone: 'Europe/Berlin', workspaceId: 'wspOne', permissions: [], tables: [
    table(PROJECTS, 'Projects', [
      field(PROJECTS, 'fldTitle', 'Title', 'text'), field(PROJECTS, 'fldStatus', 'Status', 'singleSelect', { options: [{ id: 'selOpen', name: 'Open', color: 'blue' }, { id: 'selDone',
        name: 'Done', color: 'green' }] }),
      field(PROJECTS, 'fldBudget', 'Budget', 'number', { precision: 0, allowNegative: true }), field(PROJECTS, 'fldDue', 'Due', 'date', { format: 'iso' }),
      field(PROJECTS, 'fldClient', 'Client', 'link', { tableId: CLIENTS, reverseFieldId: null, side: 'from', single: true }), field(PROJECTS, 'fldPaid', 'Paid', 'checkbox'),
      field(PROJECTS, 'fldCity', 'Client city', 'lookup', { linkFieldId: 'fldClient', targetFieldId: 'fldTown', filter: null }), field(PROJECTS, 'fldGo', 'Go', 'button', { label: 'Go',
        color: 'blue', automationId: null }),
    ]),
    table(CLIENTS, 'Clients', [field(CLIENTS, 'fldName', 'Name', 'text'), field(CLIENTS, 'fldTown', 'City', 'text'), field(CLIENTS, 'fldAll', 'Projects', 'link', { tableId: PROJECTS, reverseFieldId: 'fldClient', side: 'to', single: false })]),
  ],
};
export const find = (id: string, tableId: string = PROJECTS) => ({ id, type: 'findRecords', tableId, by: { kind: 'conditions', filter: { match: 'all', items: [] } },
  limit: 10 }) as unknown as DraftStep;
export const update = (id: string, more: object = {}) => ({ id, type: 'updateRecord', tableId: PROJECTS, fields: {}, ...more }) as unknown as DraftStep;
export const repeat = (id: string, steps: DraftStep[], items: unknown = null) => ({ id, type: 'repeat', items, steps }) as unknown as DraftStep;
export const choose = (id: string, ...branches: DraftStep[][]) => ({ id, type: 'conditional',
  branches: branches.map((steps, index) => ({ name: `Case ${index + 1}`, steps })) }) as unknown as DraftStep;
export const script = (id: string, more: object = {}) => ({ id, type: 'runScript', code: 'return 1;', inputs: {}, secretNames: [], outputs: [], ...more }) as unknown as Extract<DraftStep, { type: 'runScript' }>;
export const draft = (...steps: DraftStep[]): AutomationDraft => ({ trigger: { type: 'recordCreated', tableId: PROJECTS } as DraftTrigger, steps });
export const step = (id: string): Id<'step'> => id as Id<'step'>;
/** The tree as one short text: "a b[c d | e]". */
export const shown = (steps: readonly DraftStep[]): string => steps.map((one) => one.id + (one.type === 'repeat' ? `[${shown(one.steps)}]` : one.type === 'conditional' ? `[${one.branches.map((branch) => shown(branch.steps)).join(' | ')}]` : '')).join(' ');
export const viewOf = (content: AutomationDraft, revision = 1): AutomationView => ({
  id: 'wflOne', name: 'One', description: '', section: '', state: 'off', stateReason: '', trigger: content.trigger.type,
    tables: [], steps: [], liveVersion: null, hasChanges: true, liveProblems: 0, lastRun: null, nextAt: null,
  revision, changedBy: null, parallelRuns: 1, draft: content, problems: [], live: null, lockedScripts: [],
});
