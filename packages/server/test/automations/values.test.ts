import type { Expression, OutputRecord } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { evaluate } from '../../src/automation/running/values.ts';
import type { Scope } from '../../src/automation/running/values.ts';
import { baseId, options, p, tables, users } from '../records/fixture.ts';
import { call, create, from, item, runWorld, say, text } from './running.ts';

const acme = { id: 'recAcme', name: 'Acme' };
const birch = { id: 'recBirch', name: 'Birch' };
/** Three records as "find records" gives them. */
const records = [
  { id: 'rec1', cells: { [p.name]: 'one', [p.tasks]: [acme, birch], [p.budget]: 1.5 } },
  { id: 'rec2', cells: { [p.name]: 'two' } },
  { id: 'rec3', cells: { [p.name]: 'three', [p.tasks]: [birch], [p.budget]: 20 } },
];
function valueOf(expression: Expression, more: Partial<Scope> = {}): unknown {
  const base = runWorld().store.memory.schema(baseId)!;
  return evaluate(expression, {
    trigger: { cells: { [p.name]: 'Harbour', [p.budget]: 1.005, [p.status]: { id: options.open, name: 'Open', color: 'blue' }, [p.count]: 3 } }, base,
    steps: new Map([['stpFind', { records }]]), items: new Map([['stpLoop', records[2]]]), lists: new Map(), startedMs: Date.parse('2026-12-31T23:30:00.000Z'), missingField: (id) => new Error(`gone ${id}`), ...more,
  });
}
const list = from('stpFind', 'records');

describe('values of settings', () => {
  it('keeps the type outside of a text', () => {
    expect(valueOf(say(5))).toBe(5);
    expect(valueOf(say(null))).toBeNull();
    expect(valueOf(from('trigger', 'cells', p.budget))).toBe(1.005);
    expect(valueOf(from('trigger', 'cells', p.status))).toEqual({ id: options.open, name: 'Open', color: 'blue' });
    expect(valueOf(item('stpLoop', 'cells', p.name))).toBe('three');
    expect(valueOf(from('trigger', 'cells', p.owner, 'name'))).toBeNull();
    expect(valueOf(from('stpFind', 'records', '1', 'id'))).toBe('rec2');
    // No way into what every object of the language has.
    expect(valueOf(from('trigger', 'constructor', 'name'))).toBeNull();
  });
  it('writes values in a text as people see them, lists with a comma', () => {
    expect(valueOf(text('For ', from('trigger', 'cells', p.name), ': ', from('trigger', 'cells', p.budget), ' / ', from('trigger', 'cells', p.status), '.'))).toBe('For Harbour: 1.01 / Open.');
    expect(valueOf(text(call('map', list, 'cells', p.budget)))).toBe('1.50, 20.00');
    expect(valueOf(text(call('map', list, 'cells', p.tasks), '; ', call('map', list, 'id')))).toBe('Acme, Birch, Birch; rec1, rec2, rec3');
    expect(valueOf(text('[', from('trigger', 'cells', p.owner), ']'))).toBe('[]');
    expect(valueOf(text(say(1e-7), ' ', say(true)))).toBe('0.0000001 true');
    // A value from before the field had another type stays as it is.
    expect(valueOf(text(from('trigger', 'cells', p.budget)), { trigger: { cells: { [p.budget]: 'about 5' } } })).toBe('about 5');
    expect(valueOf(text(from('trigger', 'cells', p.modified)), { trigger: { cells: { [p.modified]: 'soon' } } })).toBe('soon');
  });
  it('has all functions', () => {
    const tasks = call('map', list, 'cells', p.tasks);
    expect(valueOf(call('first', list))).toBe(records[0]);
    expect(valueOf(call('last', list))).toBe(records[2]);
    expect([valueOf(call('first', say([]))), valueOf(call('last', say(null))), valueOf(call('first', say('x')))]).toEqual([null, null, 'x']);
    expect(valueOf(call('map', list, 'cells', p.budget))).toEqual([1.5, null, 20]);
    expect(valueOf(tasks)).toEqual([[acme, birch], null, [birch]]);
    expect(valueOf(call('flatten', tasks))).toEqual([acme, birch, birch]);
    expect(['length', 'length', 'length', 'length'].map((fn, index) => valueOf(call(fn as 'length', [list, say('four'), say(null), tasks][index]!)))).toEqual([3, 4, 0, 3]);
    expect([valueOf(call('upperCase', say('aB'))), valueOf(call('lowerCase', say('aB'))), valueOf(call('capitalize', say('aB cd'))), valueOf(call('trim', say(' a ')))]).toEqual(['AB', 'ab', 'AB cd', 'a']);
    expect(valueOf(call('upperCase', call('map', list, 'cells', p.name)))).toEqual(['ONE', 'TWO', 'THREE']);
    expect(valueOf(call('get', call('first', list), 'cells', p.name))).toBe('one');
    expect(valueOf(call('runTime'))).toBe('2026-12-31T23:30:00.000Z');
    expect(valueOf(call('runTimeIn', 'Europe/Berlin'))).toBe('2027-01-01T00:30:00+01:00');
    expect(valueOf(call('nameOf', p.budget))).toBe('budget');
    expect(valueOf(call('nameOf', tables.projects))).toBe('Table 0');
    expect(valueOf(call('toJson', from('trigger', 'cells', p.name)))).toBe('"Harbour"');
  });
  it('refuses what cannot be worked out', () => {
    expect(() => valueOf(from('stpOther', 'id'))).toThrow(/no result yet/);
    expect(() => valueOf(item('stpOther'))).toThrow(/no item/);
    expect(() => valueOf(call('runTimeIn', 'Moon/Base'))).toThrow(/time zone/);
    expect(() => valueOf(from('trigger', 'cells', 'fldAAAAAAAAAAAAAA'))).toThrow('gone fldAAAAAAAAAAAAAA');
    expect(() => valueOf(call('nameOf', 'tblAAAAAAAAAAAAAA'))).toThrow(/deleted/);
    const long = say('x'.repeat(100_000));
    expect(() => valueOf(text(...Array.from({ length: 11 }, () => long)))).toThrow(/million/);
  });
  it('uses the start of the run and the name of now', async () => {
    const w = runWorld();
    const id = w.add(w.steps([create(tables.projects, { [p.name]: text(call('runTime'), ' ', call('nameOf', p.budget)) })]));
    w.db.prepare('UPDATE fields SET name = ? WHERE id = ?').run('Money', p.budget);
    w.store.memory.schemaChanged(baseId);
    w.clock.ms += 5000;
    w.runner.wake();
    await w.settled();
    expect((w.result(id).steps[0]?.output as OutputRecord).cells[p.name]).toBe('2026-12-25T10:00:05.000Z Money');
    expect(w.store.db.prepare('SELECT created_by FROM records').get()).toEqual({ created_by: users.ada });
  });
});
