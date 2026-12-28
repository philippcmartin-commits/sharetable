import { describe, expect, it } from 'vitest';
import {
  FIELD_OPTIONS, FIELD_TYPES, asksForUser, dateOperandSchema, fieldInputSchema, fieldsInFilter, fieldsInForm, fieldsInView, filterGroupSchema, idSchema, isId, nameSchema, newId, operandProblemForField,
  operatorsFor, pageConfigSchema, queryRecordsSchema, timeZoneSchema, updateRecordsSchema, viewConfigSchema,
} from '@sharetable/shared';
import type { FilterGroup } from '@sharetable/shared';

describe('IDs', () => {
  it('are unique, have the right shape and are not mixed up between kinds', () => {
    const ids = new Set(Array.from({ length: 5000 }, () => newId('record')));
    expect(ids.size).toBe(5000);
    for (const id of ids) expect(isId('record', id)).toBe(true);
    expect(isId('table', newId('record'))).toBe(false);
    expect(idSchema('record').safeParse("rec' OR 1=1 --x").success).toBe(false);
  });
});

describe('names and time zones', () => {
  it.each(['Clients', '  Kunden ', 'Größe 2', '顧客', '👩‍👧 Family', 'مشروع'])('take %j', (name) => { expect(nameSchema(80).parse(name)).toBe(name.trim()); });
  it.each(['', '   ', 'a\u0000b', 'a\nb', '\ud800', 'x\udfff', 'a\u0085b', 'x'.repeat(81)])('refuse %j', (name) => { expect(nameSchema(80).safeParse(name).success).toBe(false); });
  it('only take zones that can be calculated with', () => {
    expect(['Europe/Berlin', 'UTC', 'America/Argentina/Buenos_Aires'].map((zone) => timeZoneSchema.safeParse(zone).success)).toEqual([true, true, true]);
    expect(['PST', 'IST', 'Europe/Nowhere', ''].map((zone) => timeZoneSchema.safeParse(zone).success)).toEqual([false, false, false, false]);
  });
});

describe('filters', () => {
  const fieldId = newId('field');
  const nest = (depth: number): FilterGroup => ({ match: 'all', items: depth === 1 ? [{ fieldId, operator: 'isEmpty' }] : [nest(depth - 1)] });
  it('nest up to five levels', () => {
    expect(filterGroupSchema.safeParse(nest(5)).success).toBe(true);
    expect(filterGroupSchema.safeParse(nest(6)).success).toBe(false);
  });
  it('have at most 200 conditions in all groups together', () => {
    const full = (count: number) => ({ match: 'any', items: Array.from({ length: count }, () => ({ fieldId, operator: 'isEmpty' })) });
    expect(filterGroupSchema.safeParse({ match: 'all', items: [full(100), full(100)] }).success).toBe(true);
    expect(filterGroupSchema.safeParse({ match: 'all', items: [full(100), full(100), full(1)] }).success).toBe(false);
  });
  it('report every field they read, at any depth', () => {
    const other = newId('field');
    expect(fieldsInFilter({ match: 'any', items: [nest(3), { fieldId: other, operator: 'is', value: 1 }] })).toEqual(new Set([fieldId, other]));
  });
  it('refuse unknown keys, operators and date conditions without a time zone', () => {
    expect(filterGroupSchema.safeParse({ match: 'all', items: [{ fieldId, operator: 'like', value: '%' }] }).success).toBe(false);
    expect(filterGroupSchema.safeParse({ match: 'all', items: [], sql: '1' }).success).toBe(false);
    expect(dateOperandSchema.safeParse({ mode: 'today' }).success).toBe(false);
    expect(dateOperandSchema.safeParse({ mode: 'today', timeZone: 'America/Mexico_City' }).success).toBe(true);
    expect(dateOperandSchema.safeParse({ mode: 'today', timeZone: 'Mars/Olympus' }).success).toBe(false);
  });
});

describe('conditions', () => {
  const fieldId = newId('field');
  const accepts = (condition: object) => filterGroupSchema.safeParse({ match: 'all', items: [{ fieldId, ...condition }] }).success;
  it('need a right side that fits the operator', () => {
    expect(accepts({ operator: 'lt' })).toBe(false);
    expect(accepts({ operator: 'isEmpty', value: 1 })).toBe(false);
    expect(accepts({ operator: 'hasAnyOf', value: 'x' })).toBe(false);
    expect(accepts({ operator: 'isWithin', value: { mode: 'today', timeZone: 'UTC' } })).toBe(false);
    expect(accepts({ operator: 'isWithin', value: { mode: 'pastWeek', timeZone: 'UTC' } })).toBe(true);
    expect(accepts({ operator: 'is', value: false })).toBe(true);
  });
  it('on dates always carry a time zone', () => {
    const date = { type: 'dateTime' } as const;
    expect(operandProblemForField(date, 'lt', '2026-12-25')).toMatch(/time zone/);
    expect(operandProblemForField({ type: 'formula', options: { result: 'date' } }, 'lt', '2026-12-25')).toMatch(/time zone/);
    expect(operandProblemForField(date, 'lt', { mode: 'exactDate', date: '2026-12-25', timeZone: 'UTC' })).toBeNull();
    expect(operandProblemForField({ type: 'number' }, 'contains', '1')).toMatch(/no such condition/);
    expect(operandProblemForField({ type: 'lookup', target: date }, 'lt', '2026-12-25')).toMatch(/time zone/);
  });
  it('accept values from earlier steps, on dates only with a time zone', () => {
    const expr = { k: 'ref', from: 'trigger', path: ['id'] };
    expect(operandProblemForField({ type: 'formula', options: { result: 'text' } }, 'contains', { expr, timeZone: null })).toBeNull();
    expect(operandProblemForField({ type: 'link' }, 'hasAnyOf', { expr, timeZone: null })).toBeNull();
    expect(operandProblemForField({ type: 'singleSelect' }, 'isAnyOf', { expr, timeZone: null })).toBeNull();
    expect(operandProblemForField({ type: 'date' }, 'is', { expr, timeZone: null })).toMatch(/time zone/);
    expect(operandProblemForField({ type: 'date' }, 'is', { expr, timeZone: 'UTC' })).toBeNull();
  });
  it('refuse empty lists, which would match everything, and know when they ask for the user', () => {
    expect(accepts({ operator: 'isNoneOf', value: [] })).toBe(false);
    expect(accepts({ operator: 'hasAllOf', value: [] })).toBe(false);
    expect(asksForUser({ match: 'any', items: [{ match: 'all', items: [{ fieldId, operator: 'is', value: { actor: 'currentUser' } }] }] })).toBe(true);
  });
});

describe('places that could reveal a hidden field', () => {
  const [a, b, c, d] = [newId('field'), newId('field'), newId('field'), newId('field')];
  it('are all reported for a view', () => {
    const view = viewConfigSchema.parse({
      type: 'kanban', stackFieldId: a, coverFieldId: null, filter: { match: 'all', items: [{ fieldId: b, operator: 'gt', value: 5 }] },
      sort: [{ fieldId: c, direction: 'asc' }], fields: [], color: { by: 'conditions', rules: [{ color: 'red', filter: { match: 'all', items: [{ fieldId: d, operator: 'isEmpty' }] } }] },
    });
    expect(fieldsInView(view)).toEqual(new Set([a, b, c, d]));
    expect(view.type !== 'form' && view.mayReveal).toBe(false);
  });
  it('must be listed on a page', () => {
    const source = (fields: object[]) => ({ tableId: newId('table'), filter: null, sort: [], fields, allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null });
    const page = (fields: object[]) => pageConfigSchema.safeParse({ type: 'dashboard', items: [{ kind: 'number', title: 'Sum', width: 3, height: 'low', source: source(fields), measure: { how: 'sum', fieldId: a } }] }).success;
    expect(page([])).toBe(false);
    expect(page([{ fieldId: a, editable: false, shown: false }])).toBe(true);
    expect(page([{ fieldId: a, editable: true, shown: false }])).toBe(false);
    const list = (shown: boolean, userFilters: string[], sort: object[] = []) => pageConfigSchema.safeParse({
      type: 'list', layout: { as: 'grid', group: [], rowHeight: 'short' }, userFilters, buttons: [], source: { ...source([{ fieldId: a, editable: false, shown }]), sort },
    }).success;
    expect(list(true, [a])).toBe(true);
    expect(list(false, [a])).toBe(false);
    expect(list(true, [], [{ fieldId: b, direction: 'asc' }])).toBe(false);
  });
  it('are reported for forms, with linked tables kept apart', () => {
    const showIf = { match: 'all', items: [{ fieldId: b, operator: 'isNotEmpty' }] };
    const linkChoices = { match: 'all', items: [{ fieldId: c, operator: 'isNotEmpty' }] };
    const form = viewConfigSchema.parse({ type: 'form', title: '', intro: '', thanks: '', fields: [{ fieldId: a, required: false, showIf, linkChoices }] });
    expect(fieldsInView(form)).toEqual(new Set([a, b]));
    expect(form.type === 'form' && fieldsInForm(form.fields).linked.get(a)).toEqual(new Set([c]));
  });
});

describe('record requests', () => {
  it('filter by name or ID and refuse an update without a field', () => {
    expect(queryRecordsSchema.safeParse({ filter: { match: 'all', items: [{ field: 'Status', operator: 'is', value: 'Done' }] } }).success).toBe(true);
    expect(updateRecordsSchema.safeParse({ records: [{ id: newId('record'), fields: {} }] }).success).toBe(false);
  });
});

describe('fields', () => {
  it('have operators for every type', () => {
    for (const type of FIELD_TYPES) expect(operatorsFor({ type, options: { result: 'text' } }).length > 0, type).toBe(type !== 'button');
    expect(operatorsFor({ type: 'rollup', options: { result: 'date' } })).toContain('isWithin');
  });
  it('check the settings of their type', () => {
    expect(fieldInputSchema.safeParse({ name: 'Rate', type: 'number', options: { precision: 2 } }).success).toBe(true);
    const wrong = fieldInputSchema.safeParse({ name: 'Rate', type: 'number', options: { precision: 99 } });
    expect(wrong.success).toBe(false);
    expect(wrong.error?.issues[0]?.path).toEqual(['options', 'precision']);
  });
  it('take no settings from a request that the server works out', () => {
    const tableId = newId('table');
    expect(fieldInputSchema.safeParse({ name: 'F', type: 'formula', options: { formula: '1+1' } }).success).toBe(true);
    expect(fieldInputSchema.safeParse({ name: 'F', type: 'formula', options: { formula: '1+1', result: 'date' } }).success).toBe(false);
    expect(fieldInputSchema.safeParse({ name: 'L', type: 'link', options: { tableId } }).success).toBe(true);
    expect(fieldInputSchema.safeParse({ name: 'L', type: 'link', options: { tableId, side: 'to' } }).success).toBe(false);
    expect(FIELD_OPTIONS.link.safeParse({ tableId, side: 'to', reverseFieldId: null }).success).toBe(false);
  });
});
