import { describe, expect, it } from 'vitest';
import { axisTexts, briefText, shortText, valueText } from '../../src/interfaces/dashboard/drawing/data/measure.ts';
import { measure } from './invented.ts';

describe('what is measured', () => {
  it('has a name', () => {
    expect([measure('count'), measure('sum', 'amount'), measure('max', 'amount'), measure('min', 'day'), measure('average', 'gone')].map(({ name }) => name))
      .toEqual(['Records', 'Sum of Amount', 'Largest Amount', 'Earliest Start', 'Average']);
  });
  it('can be added up only if it is a count or a sum', () => { expect((['count', 'sum', 'average', 'min', 'max'] as const).map((how) => measure(how, 'amount').adds)).toEqual([true, true, false, false, false]); });
  it('is whole for records, pieces and stars, but not for their average', () => {
    expect([measure('count'), measure('sum', 'pieces'), measure('max', 'stars'), measure('average', 'pieces'), measure('sum', 'amount')].map(({ isWhole }) => isWhole)).toEqual([true, true, true, false, false]);
  });
});
describe('an exact value', () => {
  it('is written like its field', () => {
    expect([valueText(1234.5, measure('sum', 'amount')), valueText(-0.0734, measure('average', 'margin')), valueText(5400, measure('sum', 'time')), valueText(12_345, measure('count')), valueText('2026-03-09', measure('min', 'day'))])
      .toEqual(['€1,234.50', '-7.3%', '1:30', '12,345', '2026-03-09']);
  });
  it('is a dash if there was nothing to measure, and that is not zero', () => { expect([valueText(null, measure('sum', 'amount')), valueText(0, measure('sum', 'amount'))]).toEqual(['–', '€0.00']); });
  it('of a field that isn\'t there any more is a plain number', () => { expect([valueText(10 / 3, measure('average', 'gone')), valueText(7, measure('sum', 'gone'))]).toEqual(['3.33', '7']); });
  it('doesn\'t become hundreds of digits', () => { expect(valueText(1.5e300, measure('sum', 'amount'))).toBe('€1.5E300'); });
});
describe('a brief value', () => {
  it('has three digits and keeps its unit', () => {
    expect([briefText(15_300.5, measure('sum', 'amount')), briefText(-1200, measure('sum', 'amount')), briefText(5400, measure('sum', 'time')), briefText(0.0734, measure('sum', 'margin')), briefText(null, measure('sum', 'amount'))])
      .toEqual(['€15.3K', '-€1.2K', '1.5 h', '7.34%', '–']);
  });
  it('is only taken if the exact one is long', () => { expect([shortText(800, measure('sum', 'amount')), shortText(73_400.5, measure('sum', 'amount'))]).toEqual(['€800.00', '€73.4K']); });
});
describe('an axis', () => {
  const on = (steps: number[], how: 'count' | 'sum' | 'average', id: string | null = null) => axisTexts(steps, measure(how, id));
  it('has the unit at every line but zero', () => {
    expect(on([0, 200, 400], 'sum', 'amount')).toEqual(['0', '€200', '€400']);
    expect(on([-0.1, 0, 0.1], 'average', 'margin')).toEqual(['-10%', '0', '10%']);
    expect(on([-5000, 0, 5000], 'sum', 'amount')).toEqual(['-€5,000', '0', '€5,000']);
  });
  it('writes all lines in the same way', () => {
    expect(on([0, 0.5, 1], 'average', 'pieces')).toEqual(['0', '0.5', '1.0']);
    expect(on([0, 5000, 10_000], 'count')).toEqual(['0', '5K', '10K']);
    expect(on([0, 2500, 5000], 'count')).toEqual(['0', '2,500', '5,000']);
  });
  it('never has the same text twice', () => { expect(on([1_000_000, 1_000_200, 1_000_400], 'count')).toEqual(['1,000,000', '1,000,200', '1,000,400']); });
  it('counts time in hours, and shorter steps like a clock', () => {
    expect(on([0, 3600, 7200], 'sum', 'time')).toEqual(['0', '1 h', '2 h']);
    expect(on([0, 1800, 3600], 'sum', 'time')).toEqual(['0:00', '0:30', '1:00']);
  });
});
