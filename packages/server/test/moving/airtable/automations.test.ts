import { automationDraftSchema, newId, readDraft, spoken } from '@sharetable/shared';
import type { AutomationDraft, LeftOut } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { MISSING } from '../../../../script-runner/src/index.ts';
import { Leftovers } from '../../../src/data/moving/parcel/left.ts';
import { planAutomation } from '../../../src/moving/airtable/automations/plan.ts';
import { scheduleOf } from '../../../src/moving/airtable/automations/schedule.ts';
import { MISSING_WHYS, scriptProblemsIn } from '../../../src/moving/airtable/automations/scripts.ts';
import { automationsIn } from '../../../src/moving/airtable/automations/shape.ts';
import { planTables } from '../../../src/moving/airtable/plan.ts';
import { tablesIn } from '../../../src/moving/airtable/schema.ts';
import { id, inventedBase, T } from './base.ts';

const { P, K } = inventedBase(0).fields;
const tables = planTables(tablesIn({ tables: inventedBase(0).tables }, new Leftovers())!, 'Europe/Berlin', new Leftovers());
const NOW = '2026-12-14T09:00:00.000Z';
function planned(trigger: object, nodes: object[] = [], more: object = {}): { draft: AutomationDraft & { steps: any[]; trigger: any }; left: LeftOut[]; problems: string[] } {
  const left = new Leftovers();
  const [there] = automationsIn({ automations: [{ id: id('wfl', 'One'), name: 'One', trigger, nodes, ...more }] });
  const made = planAutomation(there!, { tables, timeZone: 'Europe/Berlin', now: NOW, left })!;
  expect(made.published).toBeNull();
  expect(automationDraftSchema.safeParse(made.draft).success).toBe(true);
  const read = readDraft(made.draft as AutomationDraft);
  return { draft: made.draft as never, left: left.entries, problems: 'problems' in read ? read.problems.map(({ message }) => message) : [] };
}
const created = { type: 'recordCreated', inputs: { tableId: T.projects } };
const ref = ($ref: string, ...path: (string | number)[]) => ({ $ref, path });
const text = (...template: unknown[]) => ({ template });
const update = (fields: object, more: object = {}) => ({ key: 'u', type: 'updateRecord', inputs: { tableId: T.projects, rowId: text(ref('trigger', 'id')), updateRecordMethod: 'customFields', fields }, ...more });

describe('triggers', () => {
  it.each<[string, object, object]>([
    ['created', created, { type: 'recordCreated', tableId: T.projects }],
    ['updated, all fields', { type: 'recordUpdated', inputs: { tableId: T.projects } }, { type: 'recordUpdated', tableId: T.projects, viewId: null, fieldIds: 'all' }],
    ['updated, some fields in a view', { type: 'recordUpdated', inputs: { tableId: T.projects, viewId: id('viw', 'All'), fieldIds: [P('status')] } }, { type: 'recordUpdated', tableId: T.projects, viewId: id('viw', 'All'), fieldIds: [P('status')] }],
    ['enters a view', { type: 'recordEntersView', inputs: { tableId: T.projects, viewId: id('viw', 'All') } }, { type: 'recordEntersView', tableId: T.projects, viewId: id('viw', 'All') }],
    ['comment', { type: 'rowCommentCreated', inputs: { tableId: T.tasks } }, { type: 'commentCreated', tableId: T.tasks, scope: 'all' }],
    ['matches', { type: 'recordMatchesConditions', inputs: { tableId: T.projects, filter: { conjunction: 'or', conditions: [
      { fieldId: P('status'), operator: '=', value: id('sel', 'Open') }, { fieldId: P('number'), operator: '>', value: 3 }, { fieldId: P('done'), operator: '=', value: true }, { fieldId: P('day'), operator: 'isBefore', value: { mode: 'numberOfDaysAgo', numberOfDays: 3, timeZone: 'client' } },
      { conjunction: 'and', conditions: [{ fieldId: P('tags'), operator: '|', value: ['Red'] }, { fieldId: P('name'), operator: 'isEmpty' }] },
    ] } } }, { type: 'recordMatches', tableId: T.projects, filter: { match: 'any', items: [
      { fieldId: P('status'), operator: 'is', value: id('sel', 'Open') }, { fieldId: P('number'), operator: 'gt', value: 3 }, { fieldId: P('done'), operator: 'is', value: true },
      { fieldId: P('day'), operator: 'lt', value: { mode: 'daysAgo', days: 3, timeZone: 'Europe/Berlin' } },
      { match: 'all', items: [{ fieldId: P('tags'), operator: 'hasAnyOf', value: [id('sel', 'Red')] }, { fieldId: P('name'), operator: 'isEmpty' }] },
    ] } }],
  ])('%s', (_name, there, ours) => {
    const { draft, left, problems } = planned(there, [update({ [P('name')]: text('x') })]);
    expect({ trigger: draft.trigger, left, problems }).toEqual({ trigger: ours, left: [], problems: [] });
  });
  it.each<[string, object, RegExp]>([
    ['one condition that is unknown takes all of them', { type: 'recordMatchesConditions', inputs: { tableId: T.projects, filter: { conjunction: 'and', conditions: [{ fieldId: P('number'), operator: '=', value: 1 }, { fieldId: P('name'), operator: 'soundsLike', value: 'x' }] } } }, /soundsLike/],
    ['a field that is gone', { type: 'recordMatchesConditions', inputs: { tableId: T.projects, filter: { conjunction: 'and', conditions: [{ fieldId: id('fld', 'Gone'), operator: '=', value: 1 }] } } }, /field that isn’t there/],
    ['a table that is gone', { type: 'recordCreated', inputs: { tableId: T.hidden } }, /table isn’t there/],
    ['a watched field that is gone', { type: 'recordUpdated', inputs: { tableId: T.projects, fieldIds: [P('status'), id('fld', 'Gone')] } }, /field isn’t there/],
    ['a form', { type: 'formSubmitted', inputs: { tableId: T.projects, formId: id('viw', 'Send') } }, /Forms/],
    ['a web hook', { type: 'genericWebhookReceived', inputs: {} }, /genericWebhookReceived/],
  ])('%s stays open, with the original in the report', (_name, there, why) => {
    const { left, problems } = planned(there);
    expect(problems.length).toBeGreaterThan(0);
    expect(left.some((one) => why.test(one.why) && one.original !== undefined)).toBe(true);
  });
});

describe('schedules', () => {
  const around = { timeZone: 'Europe/Berlin', now: NOW };
  it.each<[object, object]>([
    [{ cron: '*/15 * * * *' }, { every: 'minutes', step: 15, start: '2026-12-14T00:00:00.000Z' }],
    [{ cron: '20 * * * *' }, { every: 'hours', step: 1, start: '2026-12-14T00:20:00.000Z' }],
    [{ cron: '0 9 * * *', timezone: 'UTC' }, { every: 'days', step: 1, start: NOW, times: [{ hour: 9, minute: 0 }], timeZone: 'UTC' }],
    [{ cron: '0 */8 * * *' }, { every: 'days', step: 1, start: NOW, times: [{ hour: 0, minute: 0 }, { hour: 8, minute: 0 }, { hour: 16, minute: 0 }], timeZone: 'Europe/Berlin' }],
    [{ cron: '30 7,17 * * 1-5' }, { every: 'weeks', step: 1, start: NOW, times: [{ hour: 7, minute: 30 }, { hour: 17, minute: 30 }], timeZone: 'Europe/Berlin', weekdays: [1, 2, 3, 4, 5] }],
    [{ cron: '0 6 1 * *' }, { every: 'months', step: 1, start: NOW, times: [{ hour: 6, minute: 0 }], timeZone: 'Europe/Berlin', days: [1] }],
    [{ frequency: 'weekly', interval: 2, hour: 8, daysOfWeek: ['monday', 'sunday'] }, { every: 'weeks', step: 2, start: NOW, times: [{ hour: 8, minute: 0 }], timeZone: 'Europe/Berlin', weekdays: [1, 0] }],
    [{ unit: 'days', interval: 3, startTime: '2026-12-01T05:30:00.000Z' }, { every: 'days', step: 3, start: '2026-12-01T05:30:00.000Z', times: [{ hour: 6, minute: 30 }], timeZone: 'Europe/Berlin' }],
  ])('%j', (there, ours) => { expect(scheduleOf(there, around)).toEqual(ours); });
  it.each([{}, { cron: 'soon' }, { cron: '*/7 * * * *' }, { cron: '*/0 * * * *' }, { cron: '0 */0 * * *' }, { cron: '0 9 1 1 *' }, { cron: '0 9 1 * 1' }, { cron: '99 9 * * *' }, { cron: '0 9-3 * * *' }, { frequency: 'yearly' }, { cron: { $ref: 'x' } }])('%j is not guessed', (there) => {
    expect(() => scheduleOf(there, around)).toThrow('when it ran');
  });
});

describe('steps and values', () => {
  it('everything that has a counterpart, with values of each kind of step', () => {
    const { draft, left, problems } = planned(created, [
      { key: 'find', type: 'findRecords', inputs: { tableId: T.tasks, maxRecords: 50, filter: { conjunction: 'and', conditions: [{ fieldId: K('title'), operator: 'contains', value: text(ref('trigger', 'cellValuesByFieldId', P('name'))) }] } } },
      { key: 'new', type: 'createRecord', inputs: { tableId: T.tasks, fields: { [K('title')]: text('For ', ref('trigger', 'name'), '!'), [K('hours')]: 2.5, [K('project')]: { tuple: [ref('trigger', 'id')] } } } },
      { key: 'sorted', type: 'sort', inputs: { list: ref('find', 'records'), sorts: [{ fieldId: K('hours'), direction: 'descending' }] } },
      { key: 'code', type: 'customScript', inputs: { code: 'output.set("n", 1)', inputVariables: { name: ref('trigger', 'cellValuesByFieldId', P('status'), 'name') } }, outputSchema: [{ name: 'n', type: 'number' }], secrets: { KEY: 'eacInvented0000001' } },
      { key: 'if', type: 'conditionalGroup', branches: [
        { name: 'Big', condition: { conjunction: 'and', conditions: [{ dataType: 'literal', left: ref('code', 'n'), operator: '>', right: 3, valueType: 'number' }, { left: ref('trigger', 'cellValuesByFieldId', P('status')), operator: '=', right: ref('new', 'id') }] }, nodes: [
          { key: 'each', type: 'repeatingGroup', inputs: { items: ref('sorted') }, nodes: [{ key: 'kill', type: 'deleteRecord', inputs: { tableId: T.tasks, rowId: ref('each', 'id') } }] },
        ] },
        { name: 'Otherwise', condition: null, nodes: [update({ [P('name')]: { fn: 'upperCase', args: [ref('new', 'cellValuesByFieldId', K('title'))] } })] },
      ] },
    ]);
    expect({ left, problems }).toEqual({ left: [], problems: [] });
    const [find, made, sorted, code, group] = draft.steps;
    const trigger = (...path: string[]) => ({ k: 'ref', from: 'trigger', path });
    expect(find).toMatchObject({ type: 'findRecords', tableId: T.tasks, limit: 50, by: { kind: 'conditions', filter: { match: 'all', items: [{ fieldId: K('title'), operator: 'contains', value: { expr: trigger('cells', P('name')), timeZone: 'Europe/Berlin' } }] } } });
    expect(made.fields).toEqual({ [K('title')]: { k: 'text', parts: [{ k: 'value', value: 'For ' }, trigger('cells', P('name')), { k: 'value', value: '!' }] }, [K('hours')]: { k: 'value', value: 2.5 }, [K('project')]: trigger('id') });
    expect(sorted).toMatchObject({ list: { k: 'ref', from: find.id, path: ['records'] }, by: [{ path: ['cells', K('hours')], direction: 'desc' }] });
    expect(code).toMatchObject({ code: 'output.set("n", 1)', inputs: { name: trigger('cells', P('status'), 'name') }, secretNames: ['KEY'], outputs: [{ name: 'n', type: 'number' }] });
    const [big, otherwise] = group.branches;
    expect(big.when.items).toEqual([{ left: { k: 'ref', from: code.id, path: ['n'] }, operator: 'gt', value: 3 }, { left: trigger('cells', P('status')), operator: 'is', value: { expr: { k: 'ref', from: made.id, path: ['id'] }, timeZone: 'Europe/Berlin' } }]);
    expect(big.steps[0]).toMatchObject({ type: 'repeat', items: { k: 'ref', from: sorted.id, path: ['items'] }, steps: [{ type: 'deleteRecord', recordId: { k: 'item', loop: big.steps[0].id, path: ['id'] } }] });
    expect(otherwise).toMatchObject({ when: null, steps: [{ fields: { [P('name')]: { k: 'call', fn: 'upperCase', args: [{ k: 'ref', from: made.id, path: ['cells', K('title')] }] } } }] });
  });
  it('a value without a counterpart stays open, and the note of the step has the original', () => {
    const { draft, left } = planned(created, [update({ [P('name')]: { fn: 'aiGuess', args: [] }, [P('notes')]: 'kept', [id('fld', 'Gone')]: 'x' }, { description: 'Mine' })]);
    expect(Object.keys(draft.steps[0].fields)).toEqual([P('notes')]);
    expect(draft.steps[0].description).toMatch(/^Mine\n\nNot taken over: field Name.*aiGuess.*"fn":"aiGuess"/s);
    expect(left.map(({ where, how }) => [where, how])).toEqual([['One / Mine', 'changed'], ['One / Mine', 'changed']]);
    expect(left[0]?.original).toContain('aiGuess');
  });
  it.each(['sendToSlack', 'sendWebhook', 'aiGenerateText', 'somethingNew', '__proto__'])('%s is not built, and what takes a value from it stays open', (type) => {
    const { draft, left } = planned(created, [{ key: 'out', type, inputs: { url: 'https://example.com' } }, update({ [P('name')]: text(ref('out', 'body')), [P('notes')]: 'x' })]);
    expect(draft.steps).toHaveLength(1);
    expect(Object.keys(draft.steps[0].fields)).toEqual([P('notes')]);
    expect(left[0]).toMatchObject({ what: 'step', how: 'missing', original: expect.stringContaining('example.com') });
  });
  it('an email comes along, with what it can\'t do in its note', () => {
    const { draft, left, problems } = planned(created, [{ key: 'mail', type: 'sendEmail', inputs: {
      to: ['ann@example.com', 'ben@example.com'], cc: text(ref('trigger', 'cellValuesByFieldId', P('name'))), bcc: 'eve@example.com', fromName: 'The boss', subject: text('About ', ref('trigger', 'cellValuesByFieldId', P('name'))), message: 'Hello',
    } }]);
    expect(draft.steps[0]).toMatchObject({
      type: 'sendEmail', to: { k: 'value', value: 'ann@example.com, ben@example.com' }, cc: { k: 'ref', from: 'trigger', path: ['cells', P('name')] }, replyTo: null,
      subject: { k: 'text', parts: [{ k: 'value', value: 'About ' }, { k: 'ref', from: 'trigger', path: ['cells', P('name')] }] }, text: { k: 'value', value: 'Hello' },
    });
    expect(draft.steps[0].description).toMatch(/hidden copy.*eve@example\.com.*sender.*The boss/s);
    expect([left.map(({ how }) => how), problems]).toEqual([['changed', 'changed'], []]);
  });
  it('an email comes along in each form that Airtable describes, also one through a connected mailbox', () => {
    const cell = (id: string, ...more: string[]): object => ref('trigger', 'cellValuesByFieldId', id, ...more);
    const mail = (type: string, inputs: object) => planned(created, [{ key: 'mail', type, externalAccountId: 'eacInvented', inputs: { subject: text('Hello'), message: text('**Hi**'), ...inputs } }]);
    for (const type of ['sendEmail', 'gmailSendEmail', 'microsoftOutlookSendEmail']) {
      const { draft, problems } = mail(type, { to: [text('ann@example.com'), text(cell(P('name')))] });
      expect(draft.steps[0], type).toMatchObject({ type: 'sendEmail', to: { k: 'text', parts: [{ k: 'value', value: 'ann@example.com' }, { k: 'value', value: ', ' }, { k: 'ref', from: 'trigger', path: ['cells', P('name')] }] } });
      expect(problems).toEqual([]);
    }
    const people = { k: 'ref', from: 'trigger', path: ['cells', P('owner')] };
    const all = mail('sendEmail', { to: [text({ fn: 'map', args: [cell(P('owner')), { fn: 'propertyGetter', args: ['email'] }] })], replyTo: [text(cell(P('owner'), 'email'))], attachments: [{ spread: cell(P('name')) }] });
    expect(all.draft.steps[0]).toMatchObject({ to: people, replyTo: people });
    expect(all.draft.steps[0].description).toMatch(/attachments/);
  });
  it('an email in a form that nobody knows stays open instead of going to somebody', () => {
    const { draft, problems } = planned(created, [{ key: 'mail', type: 'sendEmail', inputs: { to: { strange: true }, letter: 'x' } }]);
    expect(Object.keys(draft.steps[0]).sort()).toEqual(['cc', 'description', 'id', 'replyTo', 'type']);
    expect(problems).toHaveLength(3);
  });
  it('the original of a step has its kind and its texts, and no key', () => {
    const keys = ['inventedSECRETinStep', 'xoxb-1234-invented', 'T01AB/B02CD/x9Y8z7W6v5U4', 'aGk0bWluZQ==', 'q7W3e9R1t5Y8u2I4', 'hunter2', 'patInvented00001.0123456789abcdef', 'theCookie', 'fromAPair', 'inAQuery', 'patInvented00001', 'ordinaryWord'];
    const { left, draft } = planned(created, [
      { key: 'out', type: 'sendToSlack', description: 'Tell them', inputs: {
        token: text('inventedSECRETinStep'), channel: 'Sales', message: text('Hello ', ref('trigger', 'cellValuesByFieldId', P('name')), ', key q7W3e9R1t5Y8u2I4 and xoxb-1234-invented'), table: T.projects,
        hook: 'https://hooks.slack.com/services/T01AB/B02CD/x9Y8z7W6v5U4', page: 'https://example.com/shop?sign=inAQuery', plain: 'see https://example.com/about', headers: [{ key: 'Cookie', value: 'theCookie' }], requestHeaders: { Authorization: 'Basic aGk0bWluZQ==', 'X-Team': 'ordinaryWord' },
        login: { apiKey: 'hunter2', pin: 7 }, list: [{ name: 'X-Auth', value: 'fromAPair' }], note: 'patInvented00001.0123456789abcdef', id: 'patInvented00001',
      } },
      update({ [P('name')]: { fn: 'aiGuess', args: ['q7W3e9R1t5Y8u2I4'] } }),
    ], { failureNodes: [{ key: 'f', type: 'sendEmail', inputs: { password: 'hunter2' } }] });
    const all = JSON.stringify([left, draft]);
    for (const key of keys) expect(all, key).not.toContain(key);
    expect(left).toHaveLength(3);
    for (const { why } of left) expect(why).toMatch(/Headers and what looks like a key are left out/);
    for (const kept of ['sendToSlack', 'Sales', 'Hello ', T.projects, P('name'), 'https://example.com/shop', 'see https://example.com/about', 'X-Auth', 'apiKey']) expect(left[0]?.original, kept).toContain(kept);
    expect(draft.steps[0].description).toMatch(/left out of the original.*aiGuess/s);
  });
  it('steps for failures and being switched on are said', () => {
    const { left } = planned(created, [], { failureNodes: [{ key: 'f', type: 'sendEmail' }], deploymentStatus: 'deployed' });
    expect(left.map(({ why }) => why).join(' ')).toMatch(/fails.*switched on there/);
  });
  it('a branch without readable conditions is not "otherwise"', () => {
    const { draft, problems } = planned(created, [{ key: 'if', type: 'conditionalGroup', branches: [{ name: 'A', condition: { conjunction: 'and', conditions: [{ left: ref('nowhere'), operator: '=', right: 1 }] }, nodes: [] }] }]);
    expect('when' in draft.steps[0].branches[0]).toBe(false);
    expect(problems).toContain('Add at least one condition');
  });
  it('no condition can be lost in a "find records" that deletes afterwards', () => {
    const { draft, problems } = planned(created, [{ key: 'f', type: 'findRecords', inputs: { tableId: T.tasks, filter: { strange: true } } }]);
    expect(draft.steps[0].by).toBeUndefined();
    expect(problems).toContain('Choose how');
  });
});

describe('scripts', () => {
  const lines = (code: string): [number, string][] => scriptProblemsIn(code).map(({ line, why }) => [line, spoken(why)]);
  it('names the line of what won’t work, and never the line itself', () => {
    const code = ['// api.airtable.com and require("x") in a comment', 'const key = "patNotToBeShown";', 'await fetch("https://api.airtable.com/v0/meta");', 'const x = require("fs");', 'await remoteFetchAsync(url);', 'const a = await input.textAsync("?");', 'output.markdown("# x");', 'new FormData();', 'await base.createTableAsync("x", []);'].join('\n');
    const found = lines(code);
    expect(found.map(([line]) => line)).toEqual([3, 4, 5, 6, 7, 8, 9]);
    expect(JSON.stringify(found)).not.toContain('patNotToBeShown');
  });
  it('tells why each function that is missing here is missing', () => { expect(new Set(Object.values(MISSING).map(({ why }) => why))).toEqual(new Set(MISSING_WHYS)); });
  it('is quiet about what works', () => {
    expect(lines('const { id } = input.config();\nconst t = base.getTable("Tasks");\nconsole.log("require(x) remoteFetchAsync", id);\nconst r = await fetch(`https://example.com/${id}`);\noutput.set("a", (await r.json()).table);\nawait t.updateRecordAsync(id, { Name: "x" });')).toEqual([]);
  });
  it('is quick, whatever is written', () => {
    const started = performance.now();
    for (const text of ['`'.repeat(100_000), '/*'.repeat(100_000), '\'\\'.repeat(100_000), ' '.repeat(200_000), 'import '.repeat(50_000), '\n'.repeat(200_000)]) scriptProblemsIn(text);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});

describe('answers in another form', () => {
  it('finds automations wherever they stand', () => {
    const one = { automationId: id('wfl', 'A'), name: 'A', enabled: true };
    expect(automationsIn({ data: { panel: [{ name: 'Mail', items: [one] }] } })).toMatchObject([{ id: id('wfl', 'A'), section: 'Mail', isOn: true }]);
    expect(automationsIn([one, { ...one, nodes: [] }])).toHaveLength(1);
    for (const nothing of [null, 7, 'x', [], {}, { automations: 'no' }]) expect(automationsIn(nothing)).toEqual([]);
  });
  it('survives anything', () => {
    const deepIn = (key: string): object => { let deep: object = {}; for (let depth = 0; depth < 90; depth += 1) deep = { [key]: [deep] }; return deep; };
    const deep = { template: deepIn('template'), filter: deepIn('conditions'), items: deepIn('tuple'), nodes: [deepIn('nodes')], branches: [deepIn('branches')] };
    const strange = JSON.parse('{"__proto__":{"type":"x"},"constructor":1,"tableId":{"id":[]},"fields":{"__proto__":{"$ref":"trigger"}},"filter":{"conditions":[null,7,{"operator":"__proto__"}]}}') as object;
    for (const inputs of [deep, strange, null, [], 'x']) for (const type of ['recordCreated', 'recordMatchesConditions', 'cron', 'cellValueChanged', 'updateRecord', 'findRecords', 'sort', 'customScript', 'repeatingGroup', 'conditionalGroup']) {
      planned({ type, inputs }, [{ type, inputs, key: newId('step'), nodes: [deep], branches: [deep, null] }, null as never, 7 as never]);
    }
  });
});
