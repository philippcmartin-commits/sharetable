import { describe, expect, it } from 'vitest';
import { numbersOf } from '@sharetable/shared';
import type { AutomationDraft, Expression, FieldDescription } from '@sharetable/shared';
import { choicesFor, leadsToFit, searchChoices } from '../../src/automations/values/choices.ts';
import type { Choice } from '../../src/automations/values/choices.ts';
import type { Target } from '../../src/automations/values/fitting.ts';
import { helpersFor, withHelper, withoutHelper } from '../../src/automations/values/changes.ts';
import { expressionFrom, piecesOf } from '../../src/automations/values/pieces.ts';
import { pillName, pillText } from '../../src/automations/values/pillNames.ts';
import { scopeOf, shapeOf } from '../../src/automations/values/scope.ts';
import { CLIENTS, PROJECTS, base, choose, draft, find, repeat, step, update } from './invented.ts';

const ref = (from: string, ...path: string[]): Expression => ({ k: 'ref', from, path }) as Expression;
const item = (loop: string, ...path: string[]): Expression => ({ k: 'item', loop, path }) as Expression;
const text = (value: string): Expression => ({ k: 'value', value });
const fieldNamed = (name: string): FieldDescription => base.tables.flatMap(({ fields }) => fields).find((one) => one.name === name) as FieldDescription;
/** find 1, repeat 2 over it with an update 2.1 inside. */
const plan: AutomationDraft = draft(find('stpFind', CLIENTS), repeat('stpLoop', [update('stpIn')], ref('stpFind', 'records')));
const inside = scopeOf(plan, step('stpIn'), base);
const name = (expression: Expression, scope = inside): string => pillText(pillName(expression, scope));

describe('text and pills', () => {
  it('goes there and back for every shape', () => {
    const pill = ref('trigger', 'cells', 'fldTitle');
    for (const expression of [pill, text('Hello'), { k: 'text',
      parts: [text('Hello '), pill, text('\nand '), withHelper(pill, { fn: 'upperCase' })] }] as Expression[]) expect(expressionFrom(piecesOf(expression))).toEqual(expression);
  });
  it('keeps the kind of a pill that stands alone, and makes a text of everything else', () => {
    const pill = ref('trigger', 'cells', 'fldBudget');
    expect(expressionFrom([pill])).toEqual(pill);
    expect(expressionFrom([' ', pill], 'number')).toEqual(pill);
    expect(expressionFrom([' ', pill])).toEqual({ k: 'text', parts: [text(' '), pill] });
  });
  it('makes numbers only of what is surely one', () => {
    expect(expressionFrom(['12.5'], 'number')).toEqual({ k: 'value', value: 12.5 });
    expect(expressionFrom(['1.234,50'], 'number')).toEqual(text('1.234,50'));
    expect(expressionFrom(['007'])).toEqual(text('007'));
  });
  it('is nothing when it is empty', () => {
    expect(expressionFrom([])).toBeNull();
    expect(expressionFrom([''])).toBeNull();
    expect(piecesOf({ k: 'value', value: null })).toEqual([]);
  });
  it('opens texts in texts', () => { expect(piecesOf({ k: 'text', parts: [text('a'), { k: 'text', parts: [text('b'), text('c')] }] })).toEqual(['abc']); });
});
describe('what a step can use', () => {
  it('is what runs before it, not what stands around it or beside it', () => {
    const wide = draft(find('one'), choose('two', [find('a'), update('b')], [find('c')]));
    expect(scopeOf(wide, step('b'), base).before.map(({ id }) => id)).toEqual(['one', 'a']);
    expect(scopeOf(wide, step('c'), base).before.map(({ id }) => id)).toEqual(['one']);
    expect(inside.loops.map(({ id }) => id)).toEqual(['stpLoop']);
  });
  it('numbers steps so that branches differ', () => {
    expect([...numbersOf([find('one'), choose('two', [find('a')], [find('b'), repeat('c', [find('d')])])])]).toEqual([['one', '1'], ['two', '2'], ['a', '2a.1'], ['b', '2b.1'], ['c', '2b.2'], ['d', '2b.2.1']]);
  });
  it('knows the kind of a value', () => {
    expect(shapeOf(ref('trigger', 'cells', 'fldBudget'), inside)).toEqual({ is: 'number' });
    expect(shapeOf(ref('stpFind', 'records', 'cells', 'fldTown'), inside)).toEqual({ is: 'list', of: { is: 'text' } });
    expect(shapeOf(ref('stpFind', 'records', '0', 'cells', 'fldTown'), inside)).toEqual({ is: 'text' });
    expect(shapeOf(item('stpLoop', 'cells', 'fldAll'), inside)).toEqual({ is: 'list', of: { is: 'record', tableId: PROJECTS, has: 'name' } });
    expect(shapeOf(ref('trigger', 'cells', 'fldCity'), inside)).toEqual({ is: 'list', of: { is: 'text' } });
    expect(shapeOf(withHelper(ref('stpFind', 'records'), { fn: 'length' }), inside)).toEqual({ is: 'number' });
    expect(shapeOf(ref('trigger', 'cells', 'fldGone'), inside)).toBeNull();
  });
});
describe('what stands on a pill', () => {
  it('names where it comes from and what it is', () => {
    expect(name(ref('trigger', 'cells', 'fldTitle'))).toBe('Start: Title');
    expect(name(ref('stpFind', 'records'))).toBe('Step 1: The records found');
    expect(name(ref('stpFind', 'records', '0', 'cells', 'fldTown'))).toBe('Step 1: The records found › first › City');
    expect(name(item('stpLoop', 'cells', 'fldName'))).toBe('Current entry: Name');
    expect(name(withHelper(withHelper(ref('trigger', 'cells', 'fldCity'), { fn: 'first' }), { fn: 'upperCase' }))).toBe('Start: Client city (first, capital letters)');
  });
  it('says "how many" for a list and "number of letters" for a text', () => {
    expect(name(withHelper(ref('stpFind', 'records'), { fn: 'length' }))).toContain('how many');
    expect(name(withHelper(ref('trigger', 'cells', 'fldTitle'), { fn: 'length' }))).toContain('number of letters');
  });
  it('says what is wrong: deleted, later, outside of its group, another table', () => {
    const problem = (expression: Expression, scope = inside) => pillName(expression, scope).problem;
    expect(problem(ref('stpFind', 'records'))).toBeNull();
    expect(problem(ref('stpGone', 'records'))).toContain('was deleted');
    expect(problem(ref('stpFind', 'records'), scopeOf(plan, step('stpFind'), base))).toContain('doesn\'t run before');
    expect(problem(item('stpLoop', 'id'), scopeOf(plan, step('stpLoop'), base))).toContain('inside its repeating group');
    expect(problem(ref('trigger', 'cells', 'fldTown'))).toContain('doesn\'t give this value');
    expect(problem({ k: 'text', parts: [text('a'), ref('stpGone')] })).toContain('was deleted');
  });
});
describe('helpers in plain words', () => {
  it('offers only what makes sense', () => {
    const names = (expression: Expression) => helpersFor(shapeOf(expression, inside) ?? { is: 'unknown' }).map(({ fn }) => fn);
    expect(names(ref('trigger', 'cells', 'fldBudget'))).toEqual(['toJson']);
    expect(names(ref('stpFind', 'records'))).toEqual(['first', 'last', 'length', 'flatten', 'toJson']);
    expect(names(ref('trigger', 'cells', 'fldTitle'))).toEqual(['upperCase', 'lowerCase', 'capitalize', 'trim', 'length', 'toJson']);
  });
  it('takes one of several away again', () => {
    const value = ref('trigger', 'cells', 'fldCity');
    const both = withHelper(withHelper(value, { fn: 'first' }), { fn: 'trim' });
    expect(withoutHelper(both, 0)).toEqual(withHelper(value, { fn: 'trim' }));
    expect(withoutHelper(withoutHelper(both, 0), 0)).toEqual(value);
  });
});
describe('the list of values', () => {
  const open = (choices: readonly Choice[], ...names: string[]): Choice[] => names.reduce((level: readonly Choice[], wanted) => {
    const found = level.find((one) => one.name === wanted);
    if (!found?.inside) throw new Error(`Nothing in ${wanted}`);
    return found.inside();
  }, choices) as Choice[];
  const link: Target = { takes: 'field', field: fieldNamed('Client') };
  it('begins with what is nearest', () => { expect(choicesFor(inside, { takes: 'any' }).map(({ name: one }) => one)).toEqual(['The current entry', 'Step 1', 'Start', 'Time and names']); });
  it('gives a record as its ID where one record is meant', () => {
    const [current] = choicesFor(inside, { takes: 'record', tableId: CLIENTS });
    expect(current).toMatchObject({ fits: true, value: item('stpLoop', 'id') });
  });
  it('leads to the fields of a record where the record itself would only be its ID', () => {
    const [current] = choicesFor(inside, { takes: 'any' });
    expect(current?.value).toBeNull();
    expect(current?.inside?.().map(({ name: one }) => one)).toEqual(['Name', 'City', 'Projects', 'Record ID', 'Link to the record', 'All of it, as JSON for other programs']);
  });
  it('knows that a list doesn\'t fit into a link that takes one, but its first entry does', () => {
    const found = open(choicesFor(inside, link), 'Step 1')[0] as Choice;
    expect(found.fits).toBe(false);
    expect(found.inside?.()[0]).toMatchObject({ name: 'The first one', fits: true, value: ref('stpFind', 'records', '0', 'id') });
  });
  it('offers what fits first when searching, and says where it is', () => {
    const found = searchChoices(choicesFor(inside, { takes: 'field', field: fieldNamed('Budget') }), 'budget');
    expect(found[0]).toMatchObject({ value: ref('trigger', 'cells', 'fldBudget'), fits: true, above: 'Start › The record' });
    expect(searchChoices(choicesFor(inside, { takes: 'any' }), 'no such thing')).toEqual([]);
  });
  it('knows which sources lead to something that fits', () => {
    const day = choicesFor(inside, { takes: 'field', field: fieldNamed('Due') });
    expect(day.filter((one) => leadsToFit(one)).map((one) => one.name)).toEqual(['Start', 'Time and names']);
  });
});
