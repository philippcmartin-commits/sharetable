import { describe, expect, it } from 'vitest';
import type { Field, StoredCell } from '@sharetable/shared';
import { validateCell } from '../../src/data/cells/validate.ts';
import { convertToCell, splitList } from '../../src/data/cells/convert.ts';
import { recast } from '../../src/data/cells/recast.ts';
import { cellText } from '../../src/data/cells/text.ts';
import { compareKeys, sortKey } from '../../src/data/cells/compare.ts';
import { readCell } from '../../src/data/cells/read.ts';
import { clientLink, clients, context, field, file, options, people, select, tags } from './sample.ts';

const number = field('number', { precision: 2, allowNegative: false });
const money = field('currency', { precision: 2, symbol: '€' });
const percent = field('percent', { precision: 0 });
const duration = field('duration', { format: 'h:mm' });
const rating = field('rating', { max: 5 });
const us = field('date', { format: 'us' });
const european = field('date', { format: 'european' });
const time = field('dateTime', { format: 'iso', hour12: false, timeZone: null });
const one = field('link', { ...clientLink.options, single: true });

describe('validating a cell', () => {
  it.each<[Field, unknown, StoredCell]>([
    [field('text'), 'a\nb', 'a b'], [field('longText', { rich: false }), 'a\nb', 'a\nb'], [field('text'), '', null],
    [number, 0, 0], [rating, 0, null], [rating, 5, 5], [field('checkbox'), false, null], [field('checkbox'), true, true],
    [us, '2026-12-25', '2026-12-25'], [time, '2026-12-25T14:30:00+01:00', '2026-12-25T13:30:00.000Z'],
    [select, options.open, options.open], [select, { name: 'Done' }, options.done], [select, { id: options.done, name: 'old name' }, options.done],
    [tags, [options.open, { id: options.open }], [options.open]], [tags, [], null],
    [clientLink, [{ id: clients.acme, name: 'x' }, clients.birch], [clients.acme, clients.birch]],
    [field('singleUser'), people.ada, people.ada], [field('attachment'), [file], [file]],
  ])('%o accepts %o', (target, value, cell) => expect(validateCell(target, value)).toEqual(cell));

  it.each<[Field, unknown]>([
    [field('text'), 5], [field('text'), 'x'.repeat(100_001)], [number, '5'], [number, -1], [number, NaN], [number, Infinity], [rating, 6], [rating, 2.5],
    [field('checkbox'), 'true'], [us, '2026-02-30'], [us, '12/25/2026'], [time, '2026-12-25T14:30:00'], [time, '2026-02-30T00:00:00Z'], [time, '2026-12-25'],
    [select, 'Open'], [select, { name: 'Nope' }], [tags, options.open], [clientLink, 'recX'], [one, [clients.acme, clients.birch]],
    [field('singleUser'), 'Ada'], [field('autonumber'), 1], [field('formula', { formula: '1', result: 'number', timeZone: 'UTC' }), 1], [field('text'), { toString: 1 }],
  ])('%o refuses %o', (target, value) => expect(() => validateCell(target, value)).toThrow(expect.objectContaining({ code: 'invalidValue' })));
});

describe('converting text', () => {
  const find = { user: (text: string) => (text === 'Ada' || text === 'ada@example.com' ? people.ada : null), record: (_: string, name: string) => (name === 'Acme' ? clients.acme : null) };
  const convert = (target: Field, value: unknown) => convertToCell(target, value, context([]), find);
  it.each<[Field, unknown, StoredCell]>([
    [number, '1,234.50', 1234.5], [number, ' 7 ', 7], [number, [3], 3], [money, '€ 12.30', 12.3], [money, '-€5', -5], [percent, '50%', 0.5], [percent, '7', 0.07], [percent, 0.25, 0.25],
    [duration, '1:30', 5400], [duration, '-0:15', -900], [field('checkbox'), 'yes', true], [field('checkbox'), '0', null],
    [us, '12/5/2026', '2026-12-05'], [european, '5.12.2026', '2026-12-05'], [us, 'December 5, 2026', '2026-12-05'], [us, 'Sep 5 2026', '2026-09-05'],
    [time, '2026-12-25 14:30', '2026-12-25T13:30:00.000Z'], [time, '2026-07-01 2:30pm', '2026-07-01T12:30:00.000Z'], [time, '2026-12-25 12:00 am', '2026-12-24T23:00:00.000Z'],
    [select, 'open', options.open], [select, ['Done'], options.done], [tags, 'Open, Done', [options.open, options.done]], [tags, 'Late, very', [options.late]], [tags, '"Late, very", Open', [options.late, options.open]],
    [clientLink, `${clients.acme}, ${clients.birch}`, [clients.acme, clients.birch]], [clientLink, 'Acme', [clients.acme]], [clientLink, [clients.birch, 'Acme'], [clients.birch, clients.acme]],
    [field('singleUser'), 'Ada', people.ada], [field('text'), 12, '12'], [field('text'), [{ id: 'x', name: 'A' }, { id: 'y', name: 'B' }], 'A, B'], [number, '', null], [clientLink, null, null],
  ])('%o reads %o', (target, value, cell) => expect(convert(target, value)).toEqual({ cell }));
  it('names missing options instead of guessing', () => {
    expect(convert(select, 'New')).toEqual({ newOptions: ['New'] });
    expect(convert(tags, 'Open, New')).toEqual({ newOptions: ['New'] });
  });
  it.each<[Field, unknown]>([
    [number, '1,5'], [number, 'abc'], [number, [1, 2]], [number, '.'], [us, '25/12/2026'], [us, 'Foo 5 2026'], [time, '2026-12-25 25:00'], [time, '2026-12-25 13:00pm'],
    [clientLink, 'Unknown'], [field('singleUser'), 'Nobody'], [field('checkbox'), 'maybe'], [field('createdTime', { withTime: true }), '2026-12-25'],
  ])('%o refuses %o', (target, value) => expect(() => convert(target, value)).toThrow(expect.objectContaining({ code: 'invalidValue' })));
  it('splits lists with quotes', () => expect(splitList('a, "b, c" ,"d ""e""",, a')).toEqual(['a', 'b, c', 'd "e"']));
  it('splits at line breaks of every kind, and keeps a quote that never ends', () => {
    expect(splitList('a\r\nb\rc\n\n "d\ne" \nf')).toEqual(['a', 'b', 'c', 'd\ne', 'f']);
    expect(splitList('"a, b"c, "d')).toEqual(['"a', 'b"c', '"d']);
  });
  it('takes no more entries than a cell can have', () => {
    expect(splitList(Array.from({ length: 5000 }, (_, index) => index).join())).toHaveLength(5000);
    expect(() => splitList(Array.from({ length: 5001 }, (_, index) => index).join())).toThrow('At most 5000 entries');
  });
  // Every one of these took seconds or minutes with a pattern that starts again at each character.
  it.each<[string, () => unknown]>([
    ['a list of spaces', () => splitList(`${' '.repeat(50_000)}${'x"'.repeat(20_000)}`)],
    ['a list with a lone line break', () => splitList(`${' '.repeat(99_000)}\rx`)],
    ['quotes that never end', () => splitList('"a,'.repeat(33_000).slice(0, 14_000))],
    ['a percent', () => convert(percent, `1${' '.repeat(99_000)}x`)],
    ['a time', () => convert(time, `1${' '.repeat(99_000)}x`)],
    ['a number', () => convert(number, '1'.repeat(100_000))],
    ['options', () => convert(field('multiSelect', { options: Array.from({ length: 2000 }, (_, index) => ({ id: `sel${index}`, name: `Option ${index}`, color: 'blue' })) }), Array.from({ length: 5000 }, (_, index) => `OPTION ${index}`).join())],
    ['a long text in one line', () => recast(field('longText', { rich: false }), field('text'), `a${' '.repeat(99_000)}b`, context([]), find)],
  ])('is quick with %s', (_, work) => {
    const started = performance.now();
    try { work(); } catch (error) { expect(error).toMatchObject({ code: 'invalidValue' }); }
    expect(performance.now() - started).toBeLessThan(300);
  });
  it('looks at the length before any pattern', () => {
    for (const target of [number, percent, duration, us, time, field('checkbox')]) expect(() => convert(target, `${'0'.repeat(400)}1`), target.type).toThrow(/too long/);
    expect(convert(number, `${'0'.repeat(399)}1`)).toEqual({ cell: 1 });
  });
  it('makes one line of a text with several', () => {
    const line = (text: string) => recast(field('longText', { rich: false }), field('text'), text, context([]), find).cell;
    expect([line('a  \r\n\n  b\nc'), line('  a  b ')]).toEqual(['a b c', '  a  b ']);
  });
});

describe('showing, reading and sorting', () => {
  it.each<[Field, StoredCell, string]>([
    [number, 3, '3.00'], [money, -5, '-€5.00'], [percent, 0.07, '7%'], [duration, 5400, '1:30'], [duration, 3599, '1:00'], [field('duration', { format: 'h:mm:ss.S' }), 61.25, '0:01:01.3'],
    [number, 1.005, '1.01'], [number, -0.004, '-0.00'], [us, '2026-12-05', '12/5/2026'], [field('date', { format: 'friendly' }), '2026-12-05', 'December 5, 2026'], [time, '2026-12-25T23:30:00.000Z', '2026-12-26 00:30'],
    [tags, [options.open, options.late], 'Open, Late, very'], [clientLink, [clients.acme], 'Acme'], [field('singleUser'), people.cleo, ''], [field('attachment'), [file], 'Plan.pdf'],
    [field('checkbox'), true, 'checked'], [field('text'), null, ''],
    [field('formula', { formula: '', result: 'number', timeZone: 'UTC' }), { error: 'DIV_ZERO', message: 'x' }, '#ERROR'],
  ])('%o shows %o as %s', (target, cell, text) => expect(cellText(target, cell, context([]))).toBe(text));
  it('shows and reads a lookup of a lookup by its last field', () => {
    const inner = field('lookup', { linkFieldId: clientLink.id, targetFieldId: select.id, filter: null });
    const outer = field('lookup', { linkFieldId: clientLink.id, targetFieldId: inner.id, filter: null });
    const cell = [{ recordId: clients.acme, value: [options.open, options.done] }];
    expect(cellText(outer, cell, context([select, inner]))).toBe('Open, Done');
    expect(readCell(outer, cell, context([select, inner]), () => '')).toEqual([{ linkedRecordId: clients.acme, value: [{ id: options.open, name: 'Open', color: 'blue' }, { id: options.done, name: 'Done', color: 'green' }] }]);
    expect(cellText(outer, cell, context([inner]))).toBe('');
  });
  it('reads options, people, links and files with names', () => {
    const read = (target: Field, cell: StoredCell) => readCell(target, cell, context([]), (id) => `/f/${id}`);
    expect(read(select, options.open)).toEqual({ id: options.open, name: 'Open', color: 'blue' });
    expect(read(clientLink, [clients.acme])).toEqual([{ id: clients.acme, name: 'Acme' }]);
    expect(read(field('attachment'), [file])).toEqual([{ id: file, filename: 'Plan.pdf', type: 'application/pdf', size: 12, url: `/f/${file}` }]);
    expect(read(field('checkbox'), null)).toBe(false);
    expect(read(number, 0)).toBe(0);
  });
  it('sorts blanks first, options in their order and texts with numbers naturally', () => {
    const sorted = (target: Field, cells: StoredCell[]) => { const key = sortKey(target, context([])); return [...cells].sort((a, b) => compareKeys(key(a), key(b))); };
    expect(sorted(number, [10, null, 9])).toEqual([null, 9, 10]);
    expect(sorted(select, [options.done, null, options.open])).toEqual([null, options.open, options.done]);
    expect(sorted(field('text'), ['b10', 'B9', 'a', null])).toEqual([null, 'a', 'B9', 'b10']);
  });
});
