import { describe, expect, it } from 'vitest';
import type { ComparedField, LeftOut } from '@sharetable/shared';
import { differenceText, findLeft, groupLeft, kindText, sortCompared, summaryText, writtenText } from '../../src/moving/arrival/reportTexts.ts';

const left = (more: Partial<LeftOut>): LeftOut => ({ where: 'Tasks / Name', what: 'value', how: 'missing', why: 'It does not fit', count: 1, ...more });
const field = (more: Partial<ComparedField>): ComparedField => ({ tableId: 'tblA' as never, fieldId: 'fldA' as never, where: 'Tasks / Sum', records: 10, different: 0, rounded: 0, otherForm: 0, examples: [], ...more });

describe('what is missing or changed', () => {
  it('stands by kind and then by reason, the most frequent first', () => {
    const groups = groupLeft([
      left({ why: 'Rare' }), left({ why: 'Often', count: 40 }), left({ why: 'Often', where: 'Tasks / Hours', count: 2 }),
      left({ what: 'formula', why: 'No such function' }), left({ how: 'changed', what: 'field' }),
    ], 'missing');
    expect(groups.map(({ what, count, entries, reasons }) => [what, count, entries, reasons.map(({ why, count: times }) => `${why} ${times}`)])).toEqual([
      ['formula', 1, 1, ['No such function 1']], ['value', 43, 3, ['Often 42', 'Rare 1']],
    ]);
  });
  it('loses nothing on the way, whatever kinds there are', () => {
    const kinds: LeftOut['what'][] = ['field', 'formula', 'view', 'record', 'value', 'link', 'file', 'person', 'automation', 'step', 'interface', 'page', 'form', 'other'];
    const all = kinds.flatMap((what) => [left({ what }), left({ what, how: 'changed' })]);
    expect([...groupLeft(all, 'missing'), ...groupLeft(all, 'changed')].reduce((sum, { entries }) => sum + entries, 0)).toBe(all.length);
    expect([kindText('person', 1), kindText('person', 2), kindText('step', 2)]).toEqual(['1 person', '2 people', '2 steps of automations']);
  });
  it('is quick with as many entries as a report can have', () => {
    const many = Array.from({ length: 10_000 }, (_, index) => left({ where: `Tasks / ${index}`, why: `Reason ${index}` }));
    const began = performance.now();
    expect([groupLeft(findLeft(many, 'reason'), 'missing')[0]?.entries, groupLeft(findLeft(many, 'reason 4321'), 'missing')[0]?.entries]).toEqual([10_000, 1]);
    expect(performance.now() - began).toBeLessThan(500);
  });
  it('is found by all words, wherever they stand', () => {
    const all = [left({ where: 'Tasks / Due', why: 'No such day' }), left({ where: 'Clients / Due', why: 'Too long' })];
    expect(findLeft(all, ' DUE  day ')).toEqual([all[0]]);
    expect(findLeft(all, '  ')).toBe(all);
  });
});
describe('results on both sides', () => {
  it('begin with the field that differs most, and keep the same ones out', () => {
    const { different, written, same } = sortCompared([field({}), field({ where: 'a', different: 1, rounded: 3 }), field({ where: 'b', different: 7 }), field({ where: 'c', otherForm: 2 })]);
    expect([different.map(({ where }) => where), written.map(({ where }) => where), same]).toEqual([['b', 'a'], ['c'], 1]);
    expect(writtenText({ rounded: 3, otherForm: 0 })).toBe('3 rounded in another way');
  });
  it('are counted as more or fewer', () => {
    expect([differenceText({ there: 5, here: 5 }), differenceText({ there: 5, here: 2 }), differenceText({ there: 0, here: 1 })]).toEqual(['', '3 fewer', '1 more']);
  });
  it('and everything else fit into one sentence', () => {
    const report = { left: [], more: 0, compared: [], secrets: [] };
    expect(summaryText(report)).toBe('Everything came along.');
    expect(summaryText({ ...report, left: [left({ count: 3 }), left({ how: 'changed' })], compared: [field({ different: 1 })], secrets: ['a', 'b'] }))
      .toBe('3 things didn’t come along, 1 thing came along in another form, 1 field shows other results and 2 secrets have to be entered again.');
    // Something had no place in the list, so not everything came along.
    expect(summaryText({ ...report, more: 4 })).toBe('The list is full. 4 more entries had no place in it.');
  });
});
