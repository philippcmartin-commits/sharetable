import { describe, expect, it } from 'vitest';
import { csvLine, reportCsv, safeCell } from '../../src/importing/reportCsv.ts';

describe('cells a spreadsheet may not run', () => {
  it.each([
    ['=1+1', "'=1+1"],
    ['=SUM(A1)', "'=SUM(A1)"],
    ['+SUM(A1)', "'+SUM(A1)"],
    ['-2+3', "'-2+3"],
    ['@cmd', "'@cmd"],
    ['\tfoo', "'\tfoo"],
    ['=a,b', "'=a,b"],
    ['-3 apples', "'-3 apples"],
    ['-', "'-"],
    ['+', "'+"],
    ['@', "'@"],
    ['', ''],
    ['normal', 'normal'],
    ['007', '007'],
    ['-3', '-3'],
    ['+3', '+3'],
    ['-3.5', '-3.5'],
    ['+0.25', '+0.25'],
    ['-.5', '-.5'],
  ] as const)('%j becomes %j', (value, expected) => {
    expect(safeCell(value)).toBe(expected);
  });
});

describe('the left-out CSV', () => {
  it('writes the columns and one more for the reason', () => {
    const csv = reportCsv(['Name', 'Note'], [
      { values: ['Ann', 'x'], reason: 'This text is not a number' },
    ]);
    expect(csv).toBe('Name,Note,Reason\nAnn,x,This text is not a number\n');
  });

  it('quotes commas, quotes and line breaks', () => {
    expect(csvLine(['Smith, John', 'He said "hi"', 'line1\nline2'])).toBe('"Smith, John","He said ""hi""","line1\nline2"');
  });

  it('quotes a guarded value with a comma after the guard', () => {
    expect(csvLine(['=a,b'])).toBe('"\'=a,b"');
  });

  it('writes only the header when nothing was left out', () => {
    expect(reportCsv(['A'], [])).toBe('A,Reason\n');
  });

  it('guards values and never changes text otherwise', () => {
    const csv = reportCsv(['Value'], [
      { values: ['=cmd'], reason: 'A reason, with a comma' },
      { values: ['007'], reason: 'Bad' },
    ]);
    expect(csv).toBe('Value,Reason\n\'=cmd,"A reason, with a comma"\n007,Bad\n');
  });
});
