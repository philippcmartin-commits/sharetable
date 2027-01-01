/**
 * The examples of the guide as data. `test/mcp/guide.test.ts` sends every one of them, with real IDs in the place of "tblA", "fldA" and so on,
 * so that none of them can be out of date.
 */
export const FILTERS = {
  'Open and more than 5 hours': { match: 'all', items: [{ field: 'Status', operator: 'is', value: 'Open' }, { field: 'Hours', operator: 'gt', value: 5 }] },
  'Due in the last 7 days or without a date': { match: 'any', items: [{ field: 'Due', operator: 'isWithin', value: { mode: 'pastDays', days: 7, timeZone: 'Europe/Berlin' } }, { field: 'Due', operator: 'isEmpty' }] },
  'Before a day': { match: 'all', items: [{ field: 'Due', operator: 'lt', value: { mode: 'exactDate', date: '2026-03-31', timeZone: 'Europe/Berlin' } }] },
  'A group inside': { match: 'all', items: [{ field: 'Name', operator: 'contains', value: 'film' }, { match: 'any', items: [{ field: 'Done', operator: 'is', value: false }, { field: 'Hours', operator: 'isEmpty' }] }] },
} as const;

export const CELLS = {
  Name: 'Harbour film', Status: 'Open', Tags: ['Film', 'Sound'], Hours: 7.5, Budget: 1200, Share: 0.25, Length: 5400, Stars: 4, Done: true, Due: '2026-03-31', Start: '2026-03-31T08:00:00Z',
  Site: 'https://example.com', Client: ['recA'], Owner: 'usrA',
} as const;

export const FIELDS = [
  { name: 'Name', type: 'text' }, { name: 'Notes', type: 'longText', options: { rich: true } }, { name: 'Status', type: 'singleSelect', options: { options: ['Open', { name: 'Done', color: 'green' }] } },
  { name: 'Budget', type: 'currency', options: { precision: 2, symbol: '€' } }, { name: 'Client', type: 'link', options: { tableId: 'tblB', single: true } },
  { name: 'Client city', type: 'lookup', options: { linkFieldId: 'fldLink', targetFieldId: 'fldB' } }, { name: 'Jobs', type: 'count', options: { linkFieldId: 'fldLink' } },
  { name: 'Hours in all', type: 'rollup', options: { linkFieldId: 'fldLink', targetFieldId: 'fldB', formula: 'SUM(values)' } },
  { name: 'Rest', type: 'formula', options: { formula: '{Hours} * 2', format: { type: 'number', options: { precision: 1 } } } }, { name: 'Changed', type: 'modifiedTime', options: { withTime: true, watchedFieldIds: ['fldA'] } },
] as const;

const FILTER = { match: 'all', items: [{ fieldId: 'fldStatus', operator: 'isNotEmpty' }] } as const;
export const VIEWS = {
  grid: {
    type: 'grid', filter: FILTER, sort: [{ fieldId: 'fldDate', direction: 'asc' }], group: [{ fieldId: 'fldStatus', direction: 'asc' }],
    fields: [{ fieldId: 'fldA', hidden: false, width: 240 }, { fieldId: 'fldNumber', hidden: false, summary: 'sum' }],
  },
  kanban: { type: 'kanban', stackFieldId: 'fldStatus', color: { by: 'option', fieldId: 'fldStatus' } },
  calendar: { type: 'calendar', startFieldId: 'fldDate' }, gallery: { type: 'gallery' }, timeline: { type: 'timeline', startFieldId: 'fldDate', endFieldId: 'fldDate' },
} as const;

export const FORM = {
  title: 'Tell us about your film', intro: 'It takes two minutes.', thanks: 'Thank you. We will write to you.', sendLabel: 'Send',
  fields: [
    { fieldId: 'fldA', required: true, label: 'What is it called?' }, { fieldId: 'fldNumber', help: 'Roughly is enough.' },
    { fieldId: 'fldDate', showIf: { match: 'all', items: [{ fieldId: 'fldNumber', operator: 'gt', value: 5 }] } }, { fieldId: 'fldStatus', asked: false, defaultValue: 'Open' },
  ],
} as const;

export const PAGES = {
  list: {
    type: 'list', description: 'What is open',
    source: { tableId: 'tblA', filter: FILTER, fields: ['fldA', { fieldId: 'fldStatus', editable: true }], allowCreate: true },
    layout: { as: 'kanban', stackFieldId: 'fldStatus', coverFieldId: null }, userFilters: ['fldStatus'],
  },
  record: { type: 'record', source: { tableId: 'tblA', fields: ['fldA', 'fldDate', 'fldStatus'], rows: ['fldA', ['fldStatus', 'fldDate']], allowComments: true } },
  dashboard: {
    type: 'dashboard', items: [
      { kind: 'number', title: 'Hours', width: 3, height: 'low', source: { tableId: 'tblA', fields: [{ fieldId: 'fldNumber', shown: false }] }, measure: { how: 'sum', fieldId: 'fldNumber' } },
      {
        kind: 'chart', title: 'By status', width: 9, height: 'medium', source: { tableId: 'tblA', fields: [{ fieldId: 'fldStatus', shown: false }] },
        measure: { how: 'count', fieldId: null }, shape: 'bar', groupBy: 'fldStatus', splitBy: null, interval: null,
      },
      { kind: 'text', title: 'Note', width: 12, height: 'low', text: 'Hours are updated every evening.' },
    ],
  },
  form: { type: 'form', tableId: 'tblA', ...FORM }, overview: { type: 'overview', text: 'Welcome', pageIds: ['pagA'] },
} as const;

export const AUTOMATIONS = {
  'When a record is open, find others with the same status and write into each of them': {
    trigger: { type: 'recordMatches', tableId: 'tblA', filter: FILTER },
    steps: [
      {
        id: 'find', type: 'findRecords', tableId: 'tblA',
        by: { kind: 'conditions', filter: { match: 'all', items: [{ fieldId: 'fldA', operator: 'is', value: { expr: { k: 'ref', from: 'trigger', path: ['cells', 'fldA'] }, timeZone: null } }] } },
      },
      { id: 'each', type: 'repeat', items: { k: 'ref', from: 'find', path: ['records'] }, steps: [
        {
          id: 'write', type: 'updateRecord', tableId: 'tblA', recordId: { k: 'item', loop: 'each', path: ['id'] },
          fields: { fldA: { k: 'text', parts: [{ k: 'value', value: 'Seen: ' }, { k: 'item', loop: 'each', path: ['cells', 'fldA'] }] } },
        },
      ] },
    ],
  },
  'Every Monday at 8, create a record; and only if it is new, something else': {
    trigger: { type: 'schedule', missed: 'skip', schedule: { every: 'weeks', step: 1, start: '2026-01-05T00:00:00Z', times: [{ hour: 8, minute: 0 }], timeZone: 'Europe/Berlin', weekdays: [1] } },
    steps: [
      { id: 'make', type: 'createRecord', tableId: 'tblA', fields: { fldA: { k: 'value', value: 'Weekly check' } }, uniqueBy: ['fldA'], whenExists: 'keep' },
      { id: 'choose', type: 'conditional', branches: [
        {
          name: 'New', when: { match: 'all', items: [{ left: { k: 'ref', from: 'make', path: ['created'] }, operator: 'is', value: true }] },
          steps: [{ id: 'mark', type: 'updateRecord', tableId: 'tblA', recordId: { k: 'ref', from: 'make', path: ['id'] }, fields: { fldNumber: { k: 'value', value: 1 } } }],
        },
        { name: 'Otherwise', when: null, steps: [] },
      ] },
    ],
  },
  'When a record is created, tell somebody, with a link to it': {
    trigger: { type: 'recordCreated', tableId: 'tblA' },
    steps: [
      { id: 'tell', type: 'notify', userIds: ['usrA'], text: { k: 'text', parts: [{ k: 'value', value: 'New: ' }, { k: 'ref', from: 'trigger', path: ['cells', 'fldA'] }] }, recordId: { k: 'ref', from: 'trigger', path: ['id'] } },
    ],
  },
} as const;

export const SCRIPT_STEP = {
  id: 'script', type: 'runScript', inputs: { recordId: { k: 'ref', from: 'trigger', path: ['id'] } }, outputs: [{ name: 'count', type: 'number' }],
  code: 'const { recordId } = input.config();\nconst table = base.getTable("Jobs");\nconst { records } = await table.selectRecordsAsync({ fields: ["Name"] });\noutput.set("count", records.length);',
} as const;
