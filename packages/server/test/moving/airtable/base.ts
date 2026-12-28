import type { FakeBase, FakeRecord } from './fake.ts';

/** An ID that says what it is. */
export const id = (prefix: string, name: string): string => `${prefix}${name.replace(/[^A-Za-z0-9]/g, '').padEnd(14, '0').slice(0, 14)}`;
export const T = { projects: id('tbl', 'Projects'), tasks: id('tbl', 'Tasks'), rooms: id('tbl', 'Rooms'), hidden: id('tbl', 'Hidden') };
const P = (name: string): string => id('fld', `P${name}`);
const K = (name: string): string => id('fld', `K${name}`);
export const people = [
  { id: id('usr', 'Ada'), email: 'ada@example.com', name: 'Ada there' }, { id: id('usr', 'Cleo'), email: 'cleo@example.org', name: 'Cleo Example' },
] as const;
const choice = (name: string, color: string) => ({ id: id('sel', name), name, color });
const result = (type: string, options: object = {}) => ({ type, options });
export const START = Date.parse('2026-01-05T08:00:00.000Z');
const at = (minutes: number): string => new Date(START + minutes * 60_000).toISOString();

const projects = [
  { id: P('name'), name: 'Name', type: 'singleLineText', description: 'What it is called' },
  { id: P('notes'), name: 'Notes', type: 'multilineText' }, { id: P('rich'), name: 'Rich', type: 'richText' },
  { id: P('email'), name: 'Email', type: 'email' }, { id: P('site'), name: 'Site', type: 'url' }, { id: P('phone'), name: 'Phone', type: 'phoneNumber' },
  { id: P('number'), name: 'Number', type: 'number', options: { precision: 2 } }, { id: P('percent'), name: 'Percent', type: 'percent', options: { precision: 1 } },
  { id: P('price'), name: 'Price', type: 'currency', options: { precision: 2, symbol: '€' } }, { id: P('duration'), name: 'Duration', type: 'duration', options: { durationFormat: 'h:mm:ss' } },
  { id: P('rating'), name: 'Rating', type: 'rating', options: { max: 5, icon: 'heart', color: 'redBright' } }, { id: P('done'), name: 'Done', type: 'checkbox', options: { icon: 'check', color: 'greenBright' } },
  { id: P('status'), name: 'Status', type: 'singleSelect', options: { choices: [choice('Open', 'blueLight2'), choice('Closed', 'greenDark1')] } },
  { id: P('tags'), name: 'Tags', type: 'multipleSelects', options: { choices: [choice('Red', 'redBright'), choice('Blue, dark', 'cyanBright'), choice('__proto__', 'grayBright')] } },
  { id: P('owner'), name: 'Owner', type: 'singleCollaborator' }, { id: P('team'), name: 'Team', type: 'multipleCollaborators' },
  { id: P('day'), name: 'Day', type: 'date', options: { dateFormat: { name: 'european', format: 'D/M/YYYY' } } },
  { id: P('at'), name: 'At', type: 'dateTime', options: { dateFormat: { name: 'iso', format: 'YYYY-MM-DD' }, timeFormat: { name: '24hour', format: 'HH:mm' }, timeZone: 'Europe/Berlin' } },
  { id: P('files'), name: 'Files', type: 'multipleAttachments', options: { isReversed: false } },
  { id: P('tasks'), name: 'Tasks', type: 'multipleRecordLinks', options: { linkedTableId: T.tasks, inverseLinkFieldId: K('project'), isReversed: false, prefersSingleRecordLink: false } },
  { id: P('best'), name: 'Best tasks', type: 'multipleRecordLinks', options: { linkedTableId: T.tasks, inverseLinkFieldId: K('best'), isReversed: false, prefersSingleRecordLink: false } },
  { id: P('parent'), name: 'Parent', type: 'multipleRecordLinks', options: { linkedTableId: T.projects, isReversed: false, prefersSingleRecordLink: true } },
  { id: P('secret'), name: 'Secret', type: 'multipleRecordLinks', options: { linkedTableId: T.hidden, isReversed: false, prefersSingleRecordLink: false } },
  { id: P('double'), name: 'Double', type: 'formula', options: { isValid: true, formula: `{${P('number')}} * 2`, referencedFieldIds: [P('number')], result: result('number', { precision: 2 }) } },
  { id: P('words'), name: 'Words', type: 'formula', options: { isValid: true, formula: `{${P('name')}} & " is " & IF({${P('done')}}, "done", "open")`, referencedFieldIds: [], result: result('singleLineText') } },
  { id: P('ratio'), name: 'Ratio', type: 'formula', options: { isValid: true, formula: `1 / {${P('number')}}`, referencedFieldIds: [], result: result('number', { precision: 3 }) } },
  { id: P('strange'), name: 'Strange', type: 'formula', options: { isValid: true, formula: `HOLOGRAM({${P('name')}})`, referencedFieldIds: [], result: result('singleLineText') } },
  { id: P('broken'), name: 'Broken', type: 'formula', options: { isValid: false, formula: '{fldGone0000000000}', referencedFieldIds: [], result: null } },
  { id: P('hours'), name: 'Hours', type: 'rollup', options: { isValid: true, recordLinkFieldId: P('tasks'), fieldIdInLinkedTable: K('hours'), formula: 'SUM(values)', referencedFieldIds: [], result: result('number', { precision: 1 }) } },
  { id: P('unsaid'), name: 'Unsaid', type: 'rollup', options: { isValid: true, recordLinkFieldId: P('tasks'), fieldIdInLinkedTable: K('hours'), referencedFieldIds: [], result: result('number', { precision: 1 }) } },
  { id: P('count'), name: 'How many', type: 'count', options: { isValid: true, recordLinkFieldId: P('tasks') } },
  { id: P('titles'), name: 'Titles', type: 'multipleLookupValues', options: { isValid: true, recordLinkFieldId: P('tasks'), fieldIdInLinkedTable: K('title'), result: result('singleLineText') } },
  { id: P('nr'), name: 'Nr', type: 'autoNumber' }, { id: P('code'), name: 'Code', type: 'barcode' }, { id: P('ai'), name: 'Summary', type: 'aiText', options: {} },
  { id: P('made'), name: 'Made', type: 'createdTime', options: { result: result('dateTime') } }, { id: P('maker'), name: 'Maker', type: 'createdBy' },
  { id: P('changed'), name: 'Changed', type: 'lastModifiedTime', options: { isValid: true, referencedFieldIds: [P('status')], result: result('dateTime') } }, { id: P('changer'), name: 'Changer', type: 'lastModifiedBy' },
  { id: P('go'), name: 'Go', type: 'button' }, { id: P('source'), name: 'Source', type: 'externalSyncSource', options: { choices: [choice('Elsewhere', 'pinkBright')] } },
  { id: P('order'), name: 'Order', type: 'manualSort' }, { id: P('future'), name: 'Future', type: 'hologram', options: { a: 1 } },
];
const tasks = [
  { id: K('title'), name: 'Title', type: 'singleLineText' }, { id: K('hours'), name: 'Hours', type: 'number', options: { precision: 1 } },
  { id: K('project'), name: 'Project', type: 'multipleRecordLinks', options: { linkedTableId: T.projects, inverseLinkFieldId: P('tasks'), isReversed: true, prefersSingleRecordLink: true } },
  { id: K('best'), name: 'Best of', type: 'multipleRecordLinks', options: { linkedTableId: T.projects, inverseLinkFieldId: P('best'), isReversed: true, prefersSingleRecordLink: false } },
  { id: K('client'), name: 'Status of project', type: 'multipleLookupValues', options: { isValid: true, recordLinkFieldId: K('project'), fieldIdInLinkedTable: P('status'), result: result('singleSelect', { choices: [choice('Open', 'blueLight2'), choice('Closed', 'greenDark1')] }) } },
];
/** Its first field can't name a record here. */
const rooms = [{ id: id('fld', 'Rfree'), name: 'Free', type: 'checkbox', options: { icon: 'flag', color: 'redBright' } }, { id: id('fld', 'Rname'), name: 'Room', type: 'singleLineText' }];

export const bytes = { long: Buffer.alloc(300_000, 'invented '), short: Buffer.from('A short file') };
const attachment = (name: keyof typeof bytes) => ({ id: id('att', name), filename: `${name} file.txt`, size: bytes[name].length, type: 'text/plain' });
const recordId = (kind: string, index: number): string => id('rec', `${kind}${String(index).padStart(6, '0')}`);
const PROJECTS = 30;
/** What the report has to count as lost of this base: the order by hand, the form, and the links into a table that can't be read (one record has none). */
export const LOST = { fields: 1, views: 1, links: 29 };

/** 30 projects, `count` tasks and 3 rooms. What Airtable works out is worked out here by hand. */
export function inventedBase(count = 5000): FakeBase & { fields: { P: typeof P; K: typeof K } } {
  const tasksOf = (project: number): number[] => Array.from({ length: Math.ceil((count - project) / PROJECTS) }, (_, index) => project + index * PROJECTS).filter((task) => task < count);
  const hoursOf = (task: number): number => (task % 7) + 0.5;
  const project = (index: number): FakeRecord => {
    const own = tasksOf(index);
    const [status, name] = [index % 3 === 2 ? null : index % 3 === 0 ? 'Open' : 'Closed', `Project ${index}`];
    const number = index === 3 ? 0 : index * 1.25;
    const hours = own.reduce((sum, task) => sum + hoursOf(task), 0);
    // One is empty: Airtable leaves out what has no value, and boxes that aren't ticked.
    const filled = index === 7 ? {} : {
      [P('notes')]: `Two\nlines ${index}`, [P('rich')]: '**Bold** and [a link](https://example.com)', [P('email')]: `p${index}@example.com`, [P('site')]: `https://example.com/${index}`, [P('phone')]: `+49 30 ${index}`,
      [P('number')]: number, [P('percent')]: index / 100, [P('price')]: index * 9.99, [P('duration')]: index * 61, [P('rating')]: (index % 5) + 1, ...(index % 2 === 0 ? { [P('done')]: true } : {}),
      ...(status ? { [P('status')]: status } : {}), [P('tags')]: index % 2 === 0 ? ['Blue, dark', 'Red'] : ['__proto__'], [P('owner')]: people[index % 2], [P('team')]: [people[1], people[0]],
      [P('day')]: '2026-02-28', [P('at')]: at(index), ...(index < 3 ? { [P('files')]: index === 0 ? [attachment('long'), attachment('short')] : [attachment('short')] } : {}),
      [P('best')]: own.slice(1, 3).map((task) => recordId('Task', task)), ...(index > 0 ? { [P('parent')]: [recordId('Proj', index - 1)] } : {}), [P('secret')]: [recordId('Hidden', index)],
      [P('code')]: { text: `40${index}`, type: 'upce' }, [P('ai')]: { state: 'generated', value: `Summary ${index}`, isStale: false }, [P('source')]: 'Elsewhere', [P('order')]: `a${index}`, [P('future')]: { depth: [index, 'x'] },
      [P('strange')]: `Hologram ${index}`, [P('broken')]: { error: '#ERROR!' },
    };
    const isEmpty = index === 7;
    return {
      id: recordId('Proj', index), createdTime: at(index),
      fields: {
        [P('name')]: name, ...filled, [P('tasks')]: own.map((task) => recordId('Task', task)), [P('double')]: isEmpty ? 0 : number * 2, [P('words')]: `${name} is ${!isEmpty && index % 2 === 0 ? 'done' : 'open'}`,
        [P('ratio')]: isEmpty || number === 0 ? { specialValue: 'Infinity' } : 1 / number, [P('hours')]: hours, [P('unsaid')]: hours, [P('count')]: own.length, [P('titles')]: own.map((task) => `Task ${task}`),
        [P('nr')]: index + 101, [P('made')]: at(index), [P('maker')]: people[0], [P('changed')]: at(index + 1000), [P('changer')]: people[1], [P('go')]: { label: 'Go', url: 'https://example.com' },
      },
      ...(index === 0 ? { comments: [
        { id: id('com', 'Second'), author: people[1], text: 'An answer', createdTime: at(20), lastUpdatedTime: at(30), parentCommentId: id('com', 'First') },
        { id: id('com', 'First'), author: people[0], text: `Ask @[${people[1].id}] and @[ugpInvented00001]`, createdTime: at(10), lastUpdatedTime: null, mentioned: {
          [people[1].id]: { type: 'user', id: people[1].id, displayName: people[1].name, email: people[1].email }, ugpInvented00001: { type: 'userGroup', id: 'ugpInvented00001', displayName: 'Everybody' },
        } },
      ] } : {}),
    };
  };
  const task = (index: number): FakeRecord => {
    const status = index % PROJECTS === 7 || index % PROJECTS % 3 === 2 ? null : index % PROJECTS % 3 === 0 ? 'Open' : 'Closed';
    const place = Math.trunc(index / PROJECTS);
    return {
      id: recordId('Task', index), createdTime: at(100 + index),
      fields: {
        [K('title')]: `Task ${index}`, [K('hours')]: hoursOf(index), [K('project')]: [recordId('Proj', index % PROJECTS)], ...(status ? { [K('client')]: [status] } : {}),
        ...((place === 1 || place === 2) && index % PROJECTS !== 7 ? { [K('best')]: [recordId('Proj', index % PROJECTS)] } : {}),
      },
    };
  };
  const view = (name: string, type: string, visibleFieldIds?: string[]) => ({ id: id('viw', name), name, type, ...(visibleFieldIds ? { visibleFieldIds } : {}) });
  return {
    id: id('app', 'Invented'), name: 'Invented base', fields: { P, K }, files: { [id('att', 'long')]: bytes.long, [id('att', 'short')]: bytes.short },
    tables: [
      { id: T.projects, name: 'Projects', description: 'All projects', primaryFieldId: P('name'), fields: projects, views: [view('All', 'grid', [P('status'), P('name')]), view('Board', 'kanban'), view('Send', 'form'), view('Pictures', 'gallery')] },
      { id: T.tasks, name: 'Tasks', primaryFieldId: K('title'), fields: tasks, views: [view('Every task', 'grid')] },
      { id: T.rooms, name: 'Rooms', primaryFieldId: id('fld', 'Rfree'), fields: rooms, views: [] },
    ],
    records: {
      [T.projects]: Array.from({ length: PROJECTS }, (_, index) => project(index)), [T.tasks]: Array.from({ length: count }, (_, index) => task(index)),
      [T.rooms]: ['North', 'South', 'West'].map((name, index) => ({ id: recordId('Room', index), createdTime: at(index), fields: { [id('fld', 'Rname')]: name, ...(index === 1 ? { [id('fld', 'Rfree')]: true } : {}) } })),
    },
    automations: [{
      id: id('wfl', 'Welcome'), name: 'Welcome', description: 'Greets', deploymentStatus: 'deployed', trigger: { type: 'recordCreated', inputs: { tableId: T.projects } },
      nodes: [{ key: 'wac1', type: 'updateRecord', inputs: { tableId: T.projects, rowId: { template: [{ $ref: 'trigger', path: ['id'] }] }, updateRecordMethod: 'customFields', fields: { [P('status')]: { template: ['Open'] } } } }, { key: 'wac2', type: 'sendToSlack', description: 'Tell them', inputs: { to: 'x' } }],
    }],
  };
}
