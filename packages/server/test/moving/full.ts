import { newId } from '@toastable/shared';
import type { FilterGroup, Id } from '@toastable/shared';
import { dashboard, list, overview, source, studio, when } from '../pages/studio.ts';

type FieldId = Id<'field'>;
const value = (one: unknown) => ({ k: 'value', value: one });
const ref = (from: string, ...path: string[]) => ({ k: 'ref', from, path });
const step = (type: string, more: object) => ({ id: newId('step'), type, ...more });

/** A base with something of every kind: each type of field, view, page, trigger and step, and scripts that name IDs. Everything in it is invented. */
export async function fullBase() {
  const s = await studio();
  const { inBase, must, field, tasks, log } = s;
  const choice = (name: string) => ({ id: newId('option'), name, color: 'blue' });
  const things = (await must('ada', 'POST', `${inBase}/tables`, { name: 'Things', description: 'All of them', fields: [{ name: 'Name', type: 'text', options: {} }] })).id as Id<'table'>;
  const name = s.db.prepare('SELECT id FROM fields WHERE table_id = ?').get(things)?.['id'] as FieldId;
  const [red, green, small, large] = ['Red', 'Green', 'Small', 'Large'].map(choice) as [ReturnType<typeof choice>, ReturnType<typeof choice>, ReturnType<typeof choice>, ReturnType<typeof choice>];
  const f: Record<string, FieldId> = {};
  const add = async (key: string, type: string, options: object = {}, tableId = things): Promise<FieldId> => (f[key] = await field(tableId, `Field ${key}`, type, options));
  await add('longText', 'longText', { rich: true });
  await add('number', 'number', { precision: 2 });
  await add('currency', 'currency', { precision: 2, symbol: '€' });
  await add('percent', 'percent', { precision: 1 });
  await add('duration', 'duration', { format: 'h:mm' });
  await add('rating', 'rating', { max: 5 });
  await add('checkbox', 'checkbox');
  await add('singleSelect', 'singleSelect', { options: [red, green] });
  await add('multiSelect', 'multiSelect', { options: [small, large] });
  await add('date', 'date', { format: 'iso' });
  await add('until', 'date', { format: 'iso' });
  await add('dateTime', 'dateTime', { format: 'iso', hour12: false, timeZone: null });
  await add('singleUser', 'singleUser');
  await add('multiUser', 'multiUser');
  await add('attachment', 'attachment');
  await add('url', 'url');
  await add('email', 'email');
  await add('phone', 'phone');
  await add('link', 'link', { tableId: tasks });
  await add('single', 'link', { tableId: tasks, single: true, withReverse: false });
  await add('self', 'link', { tableId: things });
  await add('lookup', 'lookup', { linkFieldId: f['link'], targetFieldId: s.hours, filter: when(s.name, 'isNotEmpty') });
  await add('lookedUpFiles', 'lookup', { linkFieldId: f['self'], targetFieldId: f['attachment'] });
  await add('rollup', 'rollup', { linkFieldId: f['link'], targetFieldId: s.hours, formula: 'SUM(values)', format: { type: 'number', options: { precision: 1 } } });
  await add('count', 'count', { linkFieldId: f['link'] });
  await add('formula', 'formula', { formula: `{${f['number']}} * 2 + {${f['rollup']}}` });
  await add('nested', 'formula', { formula: `CONCATENATE({${name}}, " ", {${f['formula']}}, " ", {${f['link']}})` });
  await add('moving', 'formula', { formula: 'IF(NOW() > 0, "later", "never")' });
  await add('autonumber', 'autonumber');
  await add('button', 'button', { label: 'Go', color: 'blue', automationId: null });
  await add('opening', 'button', { label: 'Map', color: 'green', automationId: null, address: { formula: `"https://maps.example/?q=" & ENCODE_URL_COMPONENT({${name}})` } });
  await add('createdTime', 'createdTime', { withTime: true });
  await add('modifiedTime', 'modifiedTime', { withTime: true, watchedFieldIds: [f['number']] });
  await add('createdBy', 'createdBy');
  await add('modifiedBy', 'modifiedBy', { watchedFieldIds: null });
  const of = (key: string): FieldId => f[key]!;

  const ada = s.db.prepare("SELECT id FROM users WHERE name = 'Ada'").get()?.['id'] as Id<'user'>;
  const guest = s.people.get('guest')!;
  const house = await s.add(tasks, { [s.name]: 'House', [s.hours]: 3.5 });
  const roof = await s.add(tasks, { [s.name]: 'Roof, "red"', [s.hours]: 1 });
  const first = await s.add(things, {
    [name]: 'First', [of('longText')]: 'Two\nlines', [of('number')]: 1.25, [of('currency')]: 99.5, [of('percent')]: 0.5, [of('duration')]: 5400, [of('rating')]: 4, [of('checkbox')]: true,
    [of('singleSelect')]: red.id, [of('multiSelect')]: [large.id, small.id], [of('date')]: '2026-03-01', [of('until')]: '2026-03-04', [of('dateTime')]: '2026-03-01T10:30:00.000Z', [of('singleUser')]: ada, [of('multiUser')]: [guest, ada],
    [of('url')]: 'https://example.com/a', [of('email')]: 'someone@example.com', [of('phone')]: '+49 30 123', [of('link')]: [roof, house], [of('single')]: [house],
  });
  const second = await s.add(things, { [name]: 'Second', [of('self')]: [first], [of('link')]: [house] });
  await s.change(first, { [of('self')]: [first] }, 'ada', things);
  const form = new FormData();
  form.append('file', new Blob(['%PDF-1.4 plan of the house'], { type: 'application/pdf' }), 'Plan.pdf');
  const file = (await must('ada', 'POST', `${s.records(things)}/${first}/fields/${of('attachment')}/attachments`, form)).id as Id<'attachment'>;
  await s.change(first, { [of('attachment')]: [file] }, 'ada', things);
  await s.add(log, { [s.entry]: 'Started' });
  // A record in the trash and a number that is never used again.
  await must('ada', 'POST', `${s.records(things)}/delete`, { ids: [await s.add(things, { [name]: 'Gone' })] });

  const config = (type: string, more: object) => ({ type, filter: null, sort: [], fields: [], color: null, ...more });
  const view = async (called: string, settings: object, more: object = {}, tableId = things): Promise<Id<'view'>> => (await must('ada', 'POST', `${inBase}/tables/${tableId}/views`, { name: called, config: settings, ...more })).id;
  const linked = { match: 'any', items: [when(of('link'), 'hasAnyOf', [house]), when(of('singleSelect'), 'is', red.id), when(of('multiUser'), 'hasAnyOf', [guest])] } as unknown as FilterGroup;
  const question = (fieldId: string, more: object = {}) => ({ fieldId, required: false, showIf: null, linkChoices: null, ...more });
  const asked = { title: 'Tell us', intro: 'Hello', thanks: 'Thank you', fields: [question(name, { required: true }), question(of('singleSelect'), { showIf: when(name, 'isNotEmpty') }), question(of('link'), { linkChoices: when(s.name, 'contains', 'o') }), question(of('checkbox'), { asked: false, defaultValue: true })] };
  const views = {
    grid: await view('Grid', config('grid', { filter: linked, sort: [{ fieldId: of('number'), direction: 'desc' }], group: [{ fieldId: of('singleSelect'), direction: 'asc' }], rowHeight: 'tall', color: { by: 'option', fieldId: of('singleSelect') },
      fields: [{ fieldId: name, hidden: false, width: 300 }, { fieldId: of('number'), hidden: true, summary: 'sum' }, { fieldId: of('date'), hidden: false, showIf: linked }] }), { locked: true }),
    kanban: await view('Board', config('kanban', { stackFieldId: of('singleSelect'), coverFieldId: of('attachment') })),
    calendar: await view('Calendar', config('calendar', { startFieldId: of('date'), endFieldId: of('until') })),
    gallery: await view('Gallery', config('gallery', { coverFieldId: of('attachment'), color: { by: 'conditions', rules: [{ filter: when(of('number'), 'gt', 1), color: 'red' }] } })),
    timeline: await view('Timeline', config('timeline', { startFieldId: of('date'), endFieldId: of('until'), group: [] })),
    form: await view('Form', { type: 'form', ...asked }),
  };
  await view('Mine alone', config('grid', { group: [], rowHeight: 'short' }), { personal: true });

  const triggers = {
    created: { type: 'recordCreated', tableId: things }, updated: { type: 'recordUpdated', tableId: things, viewId: views.grid, fieldIds: [name, of('number')] },
    matches: { type: 'recordMatches', tableId: things, filter: when(of('singleSelect'), 'is', green.id) }, enters: { type: 'recordEntersView', tableId: things, viewId: views.kanban },
    cell: { type: 'cellChanged', tableId: things, fieldId: of('singleSelect'), from: when(of('singleSelect'), 'is', red.id), to: null }, form: { type: 'formSubmitted', tableId: things, formId: views.form },
    clicked: { type: 'buttonClicked', tableId: things }, comment: { type: 'commentCreated', tableId: things, scope: 'all' }, reaction: { type: 'reactionAdded', tableId: things, scope: 'topLevel', emoji: null },
    schedule: { type: 'schedule', schedule: { every: 'days', step: 1, start: '2026-12-14T00:00:00.000Z', times: [{ hour: 8, minute: 0 }], timeZone: 'Europe/Berlin' }, missed: 'skip' },
  };
  await must('ada', 'POST', `${inBase}/secrets`, { name: 'mailKey', value: 'never leaves' });
  const found = step('findRecords', { tableId: tasks, limit: 10, by: { kind: 'conditions', filter: when(s.name, 'isNotEmpty') } });
  const looked = step('findRecords', { tableId: things, limit: 10, by: { kind: 'view', viewId: views.gallery } });
  const loop = newId('step');
  const code = `const table = '${tasks}'; // ${s.name}\nconst rows = ['${house}', "${things}"];\noutput.set('text', table + rows.length + 'selectRecordsFast');`;
  const everyStep = [
    found, looked,
    step('notify', { userIds: [ada], groupIds: [], people: ref('trigger', 'cells', of('singleUser')), text: { k: 'text', parts: [value('See '), ref('trigger', 'cells', name)] }, recordId: ref('trigger', 'id') }),
    step('sortList', { list: ref(found.id, 'records'), by: [{ path: [s.name], direction: 'asc' }] }),
    step('createRecord', { tableId: log, fields: { [s.entry]: { k: 'text', parts: [value('New: '), ref('trigger', 'id')] } }, uniqueBy: [s.entry] }),
    step('runScript', { code, inputs: { id: ref('trigger', 'id') }, secretNames: ['mailKey'], outputs: [{ name: 'text', type: 'string' }] }),
    step('conditional', { branches: [{ when: { match: 'all', items: [{ left: ref('trigger', 'id'), operator: 'isNotEmpty' }] }, steps: [
      step('updateRecord', { tableId: things, recordId: ref('trigger', 'id'), fields: { [of('singleSelect')]: value(green.id), [of('link')]: { add: value([roof]) } } }),
    ] }, { when: null, steps: [{ id: loop, type: 'repeat', items: ref(found.id, 'records'), steps: [step('deleteRecord', { tableId: tasks, recordId: { k: 'item', loop, path: ['id'] } })] }] }] }),
  ];
  const automation = async (called: string, trigger: object, steps: object[], publish = true): Promise<Id<'automation'>> => {
    const { id } = await must('ada', 'POST', `${inBase}/automations`, { name: called, description: `Does ${called}`, section: 'Daily', draft: { trigger, steps } });
    if (publish) await must('ada', 'POST', `${inBase}/automations/${id}/publish`, { andSwitchOn: false });
    return id;
  };
  const simple = () => step('createRecord', { tableId: log, fields: { [s.entry]: value('Seen') } });
  const automations = { clicked: await automation('every step', triggers.clicked, everyStep) } as Record<string, Id<'automation'>>;
  for (const [key, trigger] of Object.entries(triggers)) if (key !== 'clicked') automations[key] = await automation(key, trigger, [simple()]);
  await must('ada', 'PATCH', `${inBase}/automations/${automations['created']}`, { draft: { trigger: triggers.created, steps: [] }, parallelRuns: 3 });
  automations['email'] = await automation('email', triggers.created, [step('sendEmail', { to: value('kim@example.com'), cc: ref('trigger', 'cells', of('email')), replyTo: null, subject: value('News'), text: ref('trigger', 'cells', name) })], false);
  automations['unfinished'] = await automation('unfinished', triggers.created, [step('createRecord', { tableId: null, fields: {} })], false).catch(() => automation('unfinished', triggers.created, [], false));
  await must('ada', 'PATCH', `${inBase}/tables/${things}/fields/${of('button')}`, { field: { type: 'button', options: { label: 'Go', color: 'blue', automationId: automations['clicked'] } } });

  const shown = [name, of('number'), of('singleSelect'), of('date'), of('until'), of('attachment'), { fieldId: of('link'), editable: true, linkChoices: when(s.name, 'isNotEmpty') }];
  const button = [{ id: 'go', label: 'Go', automationId: automations['clicked'] }];
  const acting = [
    { id: 'paint', label: 'Paint', color: 'red', set: [{ fieldId: of('singleSelect'), to: { is: 'value', value: red.id } }, { fieldId: of('date'), to: { is: 'now' } }], asks: { title: 'Sure?', text: '', yes: '' }, showIf: when(of('singleSelect'), 'isNot', red.id) },
    { id: 'drop', label: 'Drop', removes: true }, { id: 'copy', label: 'Copy', copiesLink: true },
  ];
  const detail = await s.page({ type: 'record', source: source(things, shown, { allowComments: true, rows: [[of('date'), of('until'), of('link')], [name]] }), buttons: button }, 'One thing');
  const more = (extra: object = {}) => source(things, shown, { detailPageId: detail, filter: when(of('singleSelect'), 'is', red.id), ...extra });
  const chart = { kind: 'chart', shape: 'bar', groupBy: of('date'), splitBy: of('singleSelect'), interval: 'month', order: 'group', source: source(things, shown), measure: { how: 'sum', fieldId: of('number') } };
  const pages = [detail,
    await s.page(list(more({ allowCreate: true }), { buttons: [...button, { id: 'look', label: 'Look', address: { formula: `"https://example.com/" & {${name}}`, timeZone: 'Europe/Berlin' } }, { id: 'open', label: 'Open', pageId: detail }, ...acting], userFilters: [of('singleSelect')], color: { by: 'option', fieldId: of('singleSelect') } }), 'List'),
    await s.page(list(more(), { layout: { as: 'kanban', stackFieldId: of('singleSelect'), coverFieldId: of('attachment') } }), 'Board'),
    await s.page(list(more(), { layout: { as: 'calendar', startFieldId: of('date'), endFieldId: of('until') } }), 'Calendar'),
    await s.page(list(more(), { layout: { as: 'gallery', coverFieldId: null } }), 'Gallery'),
    await s.page(dashboard({ kind: 'number', source: source(things, shown), measure: { how: 'count', fieldId: null } }, chart, { kind: 'list', source: more(), layout: { as: 'grid', group: [], rowHeight: 'short' } }, { kind: 'text', text: 'Words' }), 'Numbers'),
    await s.page({ type: 'form', tableId: things, ...asked }, 'Ask'),
  ];
  const start = await s.page(overview(...pages), 'Start');
  await s.save(start, overview(detail));
  const draft = (await s.draft(overview(start), 'ada', 'Not published')).id;
  // Last, so that the records above have only what was written into them.
  const defaults: [string, object][] = [
    ['longText', { is: 'value', value: 'Draft' }], ['number', { is: 'value', value: 1.5 }], ['checkbox', { is: 'value', value: true }], ['singleSelect', { is: 'value', value: green.id }], ['multiSelect', { is: 'value', value: [small.id, large.id] }],
    ['date', { is: 'now' }], ['dateTime', { is: 'value', value: '2026-01-31T10:00:00.000Z' }], ['singleUser', { is: 'maker' }], ['multiUser', { is: 'value', value: [ada, guest] }],
  ];
  for (const [key, one] of defaults) await must('ada', 'PATCH', `${inBase}/tables/${things}/fields/${of(key)}`, { field: { default: one } });
  return { ...s, things, thing: name, f, records: { house, roof, first, second }, file, views, automations, pages: { all: [...pages, start, draft], detail, start }, ada, guest, inRecords: s.records, code };
}
export type Full = Awaited<ReturnType<typeof fullBase>>;
