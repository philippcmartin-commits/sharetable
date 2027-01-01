import { describe, expect, it } from 'vitest';
import { doorSchema, formProblem, newId, pageConfigSchema, rowsOf, sourcesIn, viewConfigSchema } from '../src/index.ts';
import type { FormField } from '../src/index.ts';

const [a, b, c] = [newId('field'), newId('field'), newId('field')];
const source = (fields: Record<string, boolean>, more: object = {}) => ({
  tableId: newId('table'), filter: null, sort: [], fields: Object.entries(fields).map(([fieldId, shown]) => ({ fieldId, shown, editable: false })),
  allowCreate: false, allowDelete: false, allowComments: false, detailPageId: null, ...more,
});
const list = (layout: object, fields: Record<string, boolean>, more: object = {}): boolean => pageConfigSchema.safeParse({ type: 'list', layout, userFilters: [], buttons: [], source: source(fields), ...more }).success;
const grid = { as: 'grid', group: [], rowHeight: 'short' };
const at = { title: '', width: 3, height: 'low' };
const has = (fieldId: string) => ({ match: 'all', items: [{ fieldId, operator: 'isNotEmpty' }] });

describe('a list on a page', () => {
  it.each([
    ['groups', (id: string) => ({ ...grid, group: [{ fieldId: id, direction: 'asc' }] })], ['stacks', (id: string) => ({ as: 'kanban', stackFieldId: id, coverFieldId: null })],
    ['covers', (id: string) => ({ as: 'gallery', coverFieldId: id })], ['days', (id: string) => ({ as: 'calendar', startFieldId: a, endFieldId: id })],
  ])('needs a field that is shown for %s, because everyone sees its values there', (_, layout) => {
    expect(list(layout(b), { [a]: true, [b]: true })).toBe(true);
    expect(list(layout(b), { [a]: true, [b]: false })).toBe(false);
    expect(list(layout(b), { [a]: true })).toBe(false);
  });
  it('may give colours by a field that is not shown, but it has to be in the list', () => {
    const color = { by: 'conditions', rules: [{ filter: has(b), color: 'red' }] };
    expect(list(grid, { [a]: true, [b]: false }, { color })).toBe(true);
    expect(list(grid, { [a]: true }, { color })).toBe(false);
  });
  it('has each field once', () => {
    const twice = { ...source({ [a]: true }), fields: [a, a].map((fieldId) => ({ fieldId, shown: true, editable: false })) };
    expect(pageConfigSchema.safeParse({ type: 'record', source: twice, buttons: [] }).success).toBe(false);
  });
});

describe('the rows of an open record', () => {
  const rows = (...all: unknown[]) => pageConfigSchema.safeParse({ type: 'record', buttons: [], source: source({ [a]: true, [b]: true, [c]: false }, { rows: all }) });
  const [d, e] = [newId('field'), newId('field')];
  it('name fields of the page, each once and not more than four beside each other', () => {
    expect(rows([a, b], [c]).success).toBe(true);
    for (const wrong of [[[a, a]], [[a], [b, a]], [[d]], [[]], [a], [[a, b, c, d, e]]]) expect(rows(...wrong).success, JSON.stringify(wrong)).toBe(false);
  });
  it('are not there at all where nothing was said', () => {
    const page = pageConfigSchema.parse({ type: 'record', buttons: [], source: source({ [a]: true }) });
    expect(JSON.stringify(page)).not.toContain('rows');
  });
  it('close up without a field, and say nothing when none is left', () => {
    const cut = { rows: [[a, b], [b], [c]] };
    expect(rowsOf(cut, (id) => id !== b)).toEqual({ rows: [[a], [c]] });
    expect(rowsOf(cut, () => false)).toEqual({});
    expect(rowsOf({}, () => true)).toEqual({});
  });
});

describe('a dashboard', () => {
  const dashboard = (...items: object[]) => pageConfigSchema.safeParse({ type: 'dashboard', items });
  const chart = (more: object, fields: Record<string, boolean> = { [a]: false, [b]: false }) =>
    dashboard({ kind: 'chart', ...at, source: source(fields), measure: { how: 'count', fieldId: null }, shape: 'bar', groupBy: a, splitBy: null, interval: null, ...more }).success;
  it('keeps the place of each item, with texts in between', () => {
    const number = { kind: 'number', ...at, source: source({}), measure: { how: 'count', fieldId: null } };
    const page = dashboard({ kind: 'text', ...at, text: 'Hello' }, number, { kind: 'list', ...at, source: source({ [a]: true }), layout: grid });
    expect(page.success && sourcesIn(page.data).map(({ item }) => item)).toEqual([1, 2]);
  });
  it('measures what is in the list of fields', () => {
    expect(chart({})).toBe(true);
    expect(chart({ splitBy: b })).toBe(true);
    expect(chart({ splitBy: c })).toBe(false);
    expect(chart({ splitBy: b, shape: 'pie' })).toBe(false);
    expect(chart({ measure: { how: 'sum', fieldId: null } })).toBe(false);
    expect(chart({ measure: { how: 'count', fieldId: b } })).toBe(false);
  });
});

describe('a form', () => {
  const ask = (fieldId: string, more: object = {}) => ({ fieldId, required: false, showIf: null, linkChoices: null, ...more });
  const form = (...fields: object[]) => pageConfigSchema.safeParse({ type: 'form', tableId: newId('table'), title: '', intro: '', thanks: '', fields });
  it('asks each field once, and only depends on questions before', () => {
    expect(form(ask(a), ask(b, { showIf: has(a) })).success).toBe(true);
    expect(form(ask(b, { showIf: has(a) }), ask(a)).success).toBe(false);
    expect(form(ask(a, { showIf: has(a) })).success).toBe(false);
    expect(form(ask(a), ask(a)).success).toBe(false);
    expect(formProblem([ask(a), ask(a)] as unknown as FormField[])).toMatch(/twice/);
  });
  it('needs a value for a field that is not asked', () => {
    expect(form(ask(a, { asked: false })).success).toBe(false);
    expect(form(ask(a, { asked: false, defaultValue: 'Website' })).success).toBe(true);
    expect(viewConfigSchema.safeParse({ type: 'form', title: '', intro: '', thanks: '', fields: [ask(a, { asked: false })] }).success).toBe(false);
  });
});

it('a door needs a page, and takes numbers as they stand in an address', () => {
  const page = newId('page');
  expect(doorSchema.parse({})).toEqual({});
  expect(doorSchema.parse({ page, item: '2', draft: '1' })).toEqual({ page, item: 2, draft: '1' });
  for (const wrong of [{ item: '0' }, { draft: '1' }, { page, item: '-1' }, { page, item: '1.5' }, { page, draft: 'true' }, { page: 'x' }, { page, more: '' }]) expect(doorSchema.safeParse(wrong).success).toBe(false);
});
