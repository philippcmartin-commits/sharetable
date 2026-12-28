import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { numbersOf } from '@sharetable/shared';
import type { Expression, FunctionName, Id, ViewDescription } from '@sharetable/shared';
import { changedIn } from '../../src/automations/list/useAutomationMenu.tsx';
import { ViewChoice } from '../../src/automations/settings/PlaceChoices.tsx';
import { changesOfTest } from '../../src/automations/testing/results.ts';
import { carriedPieces } from '../../src/automations/values/carried.ts';
import { likelyAt } from '../../src/automations/values/likely.ts';
import { pillName } from '../../src/automations/values/pillNames.ts';
import { scopeOf } from '../../src/automations/values/scope.ts';
import { CLIENTS, PROJECTS, base, choose, draft, find, repeat, step, update } from './invented.ts';

const found = { k: 'ref', from: 'stpFind', path: ['records'] };
describe('a new step', () => {
  const content = draft(find('stpFind', CLIENTS), repeat('stpLoop', [choose('stpIf', [])], found), repeat('stpOpen', []));
  it('is about the record that started the automation, and inside a repeating group about the current one', () => {
    expect(likelyAt(content, { stepId: null, branch: null }, base)).toEqual({ tableId: PROJECTS, recordId: { k: 'ref', from: 'trigger', path: ['id'] } });
    const current = { tableId: CLIENTS, recordId: { k: 'item', loop: 'stpLoop', path: ['id'] } };
    expect(likelyAt(content, { stepId: step('stpLoop'), branch: null }, base)).toEqual(current);
    expect(likelyAt(content, { stepId: step('stpIf'), branch: 0 }, base)).toEqual(current);
  });
  it('is about nothing in a group that has no list yet', () => { expect(likelyAt(content, { stepId: step('stpOpen'), branch: null }, base)).toBeNull(); });
});

it('the test of a whole group says what the steps inside of it change', () => {
  const content = draft(find('stpFind'), repeat('stpLoop', [update('stpA')], found), choose('stpIf', [find('stpB')], [update('stpC')]));
  const changes = [{ table: 'Projects', what: 'changes records' }];
  expect(changesOfTest(content, step('stpLoop'), base)).toEqual(changes);
  expect(changesOfTest(content, step('stpIf'), base)).toEqual(changes);
  expect(changesOfTest(content, step('stpFind'), base)).toEqual([]);
});

it('takes no functions from the clipboard that do not exist', () => {
  const call = (fn: string): string => JSON.stringify([{ k: 'call', fn: 'trim', args: [{ k: 'call', fn, args: [{ k: 'value', value: 'x' }] }] }]);
  expect(carriedPieces(call('upperCase'))).toHaveLength(1);
  for (const fn of ['anything', 'constructor', '']) expect(carriedPieces(call(fn))).toBeNull();
});

it('the name of a table or field that was deleted is a problem', () => {
  const nameOf = (id: string): Expression => ({ k: 'call', fn: 'nameOf' as FunctionName, args: [{ k: 'value', value: id }] });
  const scope = scopeOf(draft(find('stpFind')), step('stpFind'), base);
  expect(pillName(nameOf(PROJECTS), scope)).toMatchObject({ name: 'Name of the table Projects', problem: null });
  expect(pillName(nameOf('fldTitle'), scope)).toMatchObject({ name: 'Name of the field Title', problem: null });
  expect(pillName(nameOf('tblGone'), scope)).toMatchObject({ name: 'Name of the table that was deleted', problem: expect.stringContaining('deleted') as string });
  expect(pillName(nameOf('fldGone'), scope)).toMatchObject({ name: 'Name of the field that was deleted', problem: expect.stringContaining('deleted') as string });
});

it('views that ask who is looking are not offered', () => {
  const view = (id: string, value: unknown) => ({ id: id as Id<'view'>, name: id, personal: false, locked: false, revision: 'r', state: 'complete',
    config: { type: 'grid', filter: { match: 'all', items: [{ fieldId: 'fldOwner', operator: 'is', value }] }, sort: [], fields: [], color: null, group: [], rowHeight: 'short' } }) as unknown as ViewDescription;
  const table = { ...base.tables[0] as (typeof base.tables)[number], views: [view('viwMine', { actor: 'currentUser' }), view('viwAll', 'usrSomebody')] };
  const html = renderToStaticMarkup(createElement(ViewChoice, { table, value: null, onChange: () => undefined }));
  expect(html).toContain('viwAll');
  expect(html).not.toContain('viwMine');
});

it('more than 26 cases have numbers of their own', () => {
  const numbers = numbersOf(draft(choose('stpIf', ...Array.from({ length: 60 }, (_, index) => [update(`stp${index}`)]))).steps);
  expect(new Set(numbers.values()).size).toBe(61);
  expect(['stp0', 'stp25', 'stp26', 'stp52'].map((id) => numbers.get(step(id)))).toEqual(['1a.1', '1z.1', '1aa.1', '1ba.1']);
});

it('only what somebody changed about an automation is sent', () => {
  const before = { name: 'A', description: 'B', section: 'C' };
  expect(changedIn(before, { ...before, section: 'D' })).toEqual({ section: 'D' });
  expect(changedIn(before, { ...before })).toEqual({});
});
