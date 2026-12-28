import { newId } from '@sharetable/shared';
import type { Expression, FindGroup, Operator, StepCondition, StepConditionGroup } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { check, filledFilter } from '../../src/automation/running/conditions.ts';
import type { Scope } from '../../src/automation/running/values.ts';
import { baseId, options, p, t, tables, users } from '../records/fixture.ts';
import { call, from, runWorld, say } from './running.ts';

const { store } = runWorld();
const now = Date.parse('2026-12-25T12:00:00Z');
const open = { id: options.open, name: 'Open', color: 'blue' };
const [acme, twin] = [{ id: newId('record'), name: 'Acme' }, { id: newId('record'), name: 'Acme' }];
const CELLS: Record<string, unknown> = {
  text: 'Harbour', number: 5, price: 1.005, yes: true, no: false, day: '2026-12-24', time: '2026-12-25T03:00:00.000Z', status: open, links: [acme], people: [{ id: users.ada, name: 'Ada' }],
  file: [{ id: newId('attachment'), filename: 'Plan.pdf', type: 'application/pdf', size: 1, url: '' }], broken: { error: 'NAN', message: '' },
  lookup: [{ linkedRecordId: acme.id, value: open }, { linkedRecordId: acme.id, value: null }], numbers: [1, 9], days: ['2026-12-01', '2026-12-31'], [p.budget]: 1.005, digits: '7',
};
const scope: Scope = { trigger: { cells: CELLS as never }, steps: new Map(), items: new Map(), lists: new Map(), startedMs: now, base: store.memory.schema(baseId)!, missingField: (id) => new Error(`gone ${id}`) };
const cell = (name: string): Expression => from('trigger', 'cells', name);
const right = (expr: Expression, timeZone: string | null = null) => ({ expr, timeZone });
function holds(left: Expression | string, operator: Operator, value?: StepCondition['value']): boolean {
  return check({ match: 'all', items: [{ left: typeof left === 'string' ? cell(left) : left, operator, ...(value === undefined ? {} : { value }) }] }, scope, now).holds;
}

describe('conditions of branches', () => {
  it('compares texts, numbers and yes or no', () => {
    expect([holds('text', 'is', 'Harbour'), holds('text', 'is', 'harbour'), holds('text', 'contains', 'HARB'), holds('text', 'doesNotContain', 'x'), holds('text', 'isNot', 'x')]).toEqual([true, false, true, true, true]);
    expect([holds('number', 'gt', 4), holds('number', 'gt', 5), holds('number', 'lte', 5), holds('number', 'is', 5), holds('number', 'isNot', 5)]).toEqual([true, false, true, true, false]);
    expect([holds('digits', 'gt', 6), holds('text', 'gt', 6), holds('missing', 'lt', 6)]).toEqual([true, false, false]);
    expect([holds('yes', 'is', true), holds('no', 'is', false), holds('missing', 'is', false), holds('missing', 'is', true)]).toEqual([true, true, true, false]);
    expect([holds('missing', 'isEmpty'), holds('no', 'isEmpty'), holds('text', 'isNotEmpty'), holds(say([]), 'isEmpty'), holds('broken', 'isEmpty')]).toEqual([true, false, true, true, false]);
    // As the number looks in its field.
    expect([holds(p.budget, 'contains', '1.01'), holds('price', 'contains', '1.01')]).toEqual([true, false]);
  });
  it('compares lists and their length', () => {
    expect([holds(call('length', cell('links')), 'gt', 0), holds(call('length', cell('missing')), 'gt', 0)]).toEqual([true, false]);
    expect([holds('lookup', 'hasAnyOf', [options.open]), holds('lookup', 'hasNoneOf', [options.open]), holds('lookup', 'isExactly', [options.open]), holds('lookup', 'hasAllOf', [options.open, options.done])]).toEqual([true, false, true, false]);
    expect([holds('numbers', 'gt', 8), holds('numbers', 'gt', 9)]).toEqual([true, false]);
    expect(holds(say(['a', 'b']), 'hasAllOf', ['b', 'a'])).toBe(true);
  });
  it('knows options by ID and name, records and people by ID', () => {
    expect([holds('status', 'is', options.open), holds('status', 'is', 'Open'), holds('status', 'isAnyOf', [options.done]), holds('status', 'isNoneOf', [options.done])]).toEqual([true, true, false, true]);
    // The same option in another field.
    expect(holds('status', 'is', right({ k: 'call', fn: 'get', args: [cell('lookup'), say('0'), say('value')] }))).toBe(true);
    const other = { ...scope, trigger: { cells: { ...CELLS, twin: [twin], mine: [acme] } as never } };
    const same = (name: string) => check({ match: 'all', items: [{ left: cell('links'), operator: 'hasAnyOf', value: right(cell(name)) }] }, other, now).holds;
    expect([same('mine'), same('twin')]).toEqual([true, false]);
    expect([holds('links', 'contains', 'acm'), holds('people', 'hasAnyOf', [users.ada]), holds('people', 'hasAnyOf', [users.ben])]).toEqual([true, true, false]);
    expect([holds('file', 'fileNameContains', 'plan'), holds('file', 'fileTypeIs', 'image'), holds('file', 'isNotEmpty')]).toEqual([true, false, true]);
  });
  it('compares days in the zone of the condition', () => {
    const day = (mode: 'today' | 'yesterday', timeZone = 'UTC') => ({ mode, timeZone });
    expect([holds('day', 'lt', day('today')), holds('day', 'is', day('yesterday')), holds('time', 'is', day('today')), holds('time', 'is', day('yesterday', 'America/Mexico_City'))]).toEqual([true, true, true, true]);
    expect([holds('time', 'isWithin', { mode: 'thisWeek', timeZone: 'UTC' }), holds('day', 'isWithin', { mode: 'nextWeek', timeZone: 'UTC' })]).toEqual([true, false]);
    expect([holds('time', 'gt', right(cell('day'), 'UTC')), holds('time', 'is', right(cell('day'), 'America/Mexico_City')), holds('day', 'lt', right(cell('time')))]).toEqual([true, true, true]);
    expect([holds('text', 'is', day('today')), holds('days', 'gt', day('today')), holds('days', 'is', day('today'))]).toEqual([false, true, false]);
  });
  it('matches nothing if the right side is empty, whatever the condition says', () => {
    for (const operator of ['is', 'isNot', 'contains', 'doesNotContain', 'gt', 'isNoneOf', 'hasNoneOf'] as const) expect([operator, holds('text', operator, right(cell('missing')))]).toEqual([operator, false]);
  });
  it('says why a comparison makes no sense', () => {
    expect(() => holds('number', 'gt', right(cell('text')))).toThrow(/needs a number/);
    expect(() => holds('day', 'is', right(cell('days')))).toThrow(/takes one value, but the step gives 2/);
    expect(() => holds('text', 'is', right(cell('broken')))).toThrow(/has an error/);
    expect(() => holds('links', 'hasAnyOf', right(say('Acme')))).toThrow(/needs a record, not a text/);
  });
  it('joins groups and shows what was compared', () => {
    const one = (left: string, value: string): StepCondition => ({ left: cell(left), operator: 'is', value });
    const group: StepConditionGroup = { match: 'any', items: [one('text', 'x'), { match: 'all', items: [one('text', 'Harbour'), { left: cell('number'), operator: 'gt', value: right(say('3')) }] }] };
    expect(check(group, scope, now)).toEqual({
      match: 'any', holds: true, items: [{ left: 'Harbour', operator: 'is', value: 'x', holds: false },
        { match: 'all', holds: true, items: [{ left: 'Harbour', operator: 'is', value: 'Harbour', holds: true }, { left: 5, operator: 'gt', value: '3', holds: true }] }],
    });
  });
});

describe('conditions of "find records"', () => {
  const filled = (fieldId: `fld${string}`, operator: Operator, value: Expression, tableId = tables.projects): unknown => {
    const group: FindGroup = { match: 'all', items: [{ fieldId, operator, value: right(value, 'America/Mexico_City') }] };
    const [item] = filledFilter(group, tableId, scope).items;
    return (item as { value?: unknown }).value;
  };
  it('brings values into the form of the field', () => {
    expect([filled(p.status, 'is', say('done')), filled(p.status, 'is', cell('status')), filled(p.status, 'isAnyOf', say(['Open', 'Lost']))]).toEqual([options.done, options.open, [options.open, 'Lost']]);
    expect([filled(p.budget, 'gt', say('1,200')), filled(p.name, 'is', say(5)), filled(p.name, 'contains', cell('people'))]).toEqual([1200, '5', 'Ada']);
    expect(filled(p.tasks, 'hasAnyOf', say(`${acme.id}, ${twin.id}`))).toEqual([acme.id, twin.id]);
    expect(filled(p.modified, 'is', cell('time'))).toEqual({ mode: 'exactDate', date: '2026-12-24', timeZone: 'America/Mexico_City' });
    expect(filled(t.label, 'contains', from('trigger', 'cells', 'links', 'id'), tables.tasks)).toBe(acme.id);
    expect(filled(p.name, 'is', cell('missing'))).toBeUndefined();
    expect(() => filled(p.name, 'is', say('x'), tables.tasks)).toThrow(`gone ${p.name}`);
  });
});
