import { describe, expect, it } from 'vitest';
import { parseFormula } from '../../../../src/formula/parse.ts';
import { translate } from '../../../../src/moving/airtable/formulas/translate.ts';
import { idOf, translated, withIds } from './fields.ts';

const SAME = [
  '1', '1.5', '.5', '1e3', '-1', '--1', '+1', '"a"', "'a'", '""', '"it\'s"', '"a \\"quoted\\" word"', "'it\\'s'", '"line\\nline"', '"a\\tb"', '"back\\\\slash"', '"ä 日本 😀"', '"// no remark"', '"/* none */"', '"{Price}"',
  '{Name}', '{Price} * 1.19', '{Price}*{Count}', '({Price} + {Count}) * 2', '{Price} - {Count} - 1', '{Price} / {Count}', '1 + 2 * 3', '{Price} + {Count}',
  '{Name} & " " & {Notes}', '{Name}&"-"&{Count}', '"Total: " & {Price} + 1', '{Name} = "x"', '{Name} != "x"', '{Price} > 10', '{Price} >= 10', '{Price} < 10', '{Price} <= 10', '{Name} = BLANK()', '{Due} = BLANK()', '{Tags} = "a"', '{Price} = 5', '{Done} = TRUE()',
  'IF({Done}, "yes", "no")', 'IF({Price} > 10, "big")', 'IF(AND({Price} > 1, {Count} < 5), 1, 2)', 'IF(OR({Name}, {Notes}), 1)', 'NOT({Done})', 'XOR({Done}, {Price} > 1)',
  'IF({Price} > 100, "A",\n  IF({Price} > 50, "B",\n    "C"))', 'SWITCH({Name}, "a", 1, "b", 2, 0)', 'SWITCH({Name}, "a", 1)', 'ERROR()', 'IF({Count}, {Price} / {Count}, ERROR("none"))', 'ISERROR({Price} / {Count})', 'IFERROR({Price} / {Count}, 0)', 'BLANK()', 'TRUE()', 'FALSE()',
  'LEFT({Name}, 3)', 'RIGHT({Name}, 3)', 'MID({Name}, 2, 3)', 'LEN({Name})', 'LOWER({Name})', 'UPPER({Name})', 'TRIM({Name})', 'FIND("a", {Name})', 'FIND("a", {Name}, 2)', 'SEARCH("a", {Name})', 'REPLACE({Name}, 1, 2, "x")', 'SUBSTITUTE({Name}, "a", "b")',
  'SUBSTITUTE({Name}, "a", "b", 1)', 'REPT("★", {Count})', 'T({Name})', 'CONCATENATE({Name}, "-", {Notes})', 'ENCODE_URL_COMPONENT({Name})', 'VALUE({Name})', 'REGEX_MATCH({Name}, "^a")', 'REGEX_EXTRACT({Name}, "[0-9]+")', 'REGEX_REPLACE({Name}, "\\\\s", "")',
  'ABS({Price})', 'INT({Price})', 'ROUND({Price}, 2)', 'ROUNDUP({Price}, 0)', 'ROUNDDOWN({Price}, 0)', 'CEILING({Price}, 5)', 'FLOOR({Price}, 5)', 'MOD({Count}, 2)', 'POWER({Price}, 2)', 'SQRT({Price})', 'EXP(1)', 'LOG({Price})', 'LOG({Price}, 2)', 'EVEN({Price})', 'ODD({Price})',
  'SUM({Price}, {Count})', 'AVERAGE({Price}, {Count})', 'MAX({Price}, {Count})', 'MIN({Price}, {Count})', 'COUNT({Price}, {Count})', 'COUNTA({Name}, {Notes})', 'COUNTALL({Tags})',
  'ARRAYJOIN({Tags}, "; ")', 'ARRAYUNIQUE({Tags})', 'ARRAYCOMPACT({Tags})', 'ARRAYFLATTEN({Tags})', 'ARRAYSLICE({Tags}, 1, 2)',
  'TODAY()', 'NOW()', 'YEAR({Due})', 'MONTH({Due})', 'DAY({Due})', 'HOUR({Due})', 'MINUTE({Due})', 'SECOND({Due})', 'WEEKDAY({Due})', 'WEEKDAY({Due}, "Monday")', 'WEEKNUM({Due}, "Monday")',
  "DATEADD({Due}, 1, 'days')", "DATEADD({Due}, -2, 'M')", "DATETIME_DIFF({Due}, TODAY(), 'days')", 'DATETIME_DIFF({Due}, {Start})', "IS_SAME({Due}, TODAY(), 'day')", 'IS_BEFORE({Due}, TODAY())', 'IS_AFTER({Due}, {Start})', 'WORKDAY({Start}, 5)',
  "WORKDAY({Start}, 5, '2026-12-25, 2026-12-26')", 'WORKDAY_DIFF({Start}, {Due})', 'DATESTR({Due})', 'TIMESTR({Due})', 'DATETIME_FORMAT({Due})', "DATETIME_FORMAT({Due}, 'DD.MM.YYYY')", "DATETIME_FORMAT({Due}, 'dddd, MMMM Do YYYY')", "DATETIME_FORMAT({Due}, '[Week] w')",
  "DATETIME_FORMAT(SET_TIMEZONE({Due}, 'Europe/Berlin'), 'YYYY-MM-DD HH:mm')", "SET_LOCALE({Due}, 'de')", "DATETIME_PARSE({Name}, 'D MMM YYYY HH:mm')", 'FROMNOW({Due})', 'TONOW({Due})', 'CREATED_TIME()', 'LAST_MODIFIED_TIME()', 'LAST_MODIFIED_TIME({Name}, {Price})',
];
const CHANGED: [string, string][] = [
  ['"Hello " + {Name}', '"Hello " & {Name}'], ['{Name} + {Notes}', '{Name} & {Notes}'], ['{Name} + " " + {Notes}', '{Name} & " " & {Notes}'], ['{Price} + 1 + " €"', '{Price} + 1 & " €"'], ['"No. " + {Count} * 2', '"No. " & {Count} * 2'],
  ['2 * {Count} + " pieces"', '2 * {Count} & " pieces"'], ['"a" + {Count} - 1', '("a" & {Count}) - 1'], ['LEFT({Name}, 1) + LEFT({Notes}, 1)', 'LEFT({Name}, 1) & LEFT({Notes}, 1)'], ['IF({Name} + {Notes} = "ab", 1)', 'IF({Name} & {Notes} = "ab", 1)'],
  ['IF({Done}, "x", "y") + {Count}', 'IF({Done}, "x", "y") & {Count}'], ['("a" + {Name}) & "b"', '("a" & {Name}) & "b"'], ['SWITCH({Name}, "a", "b", "c") + 1', 'SWITCH({Name}, "a", "b", "c") & 1'],
  ['{Done} = 1', '{Done} = TRUE()'], ['1 = {Done}', 'TRUE() = {Done}'], ['{Done} = 0', '{Done} = FALSE()'], ['{Done} != 1', '{Done} != TRUE()'], ['AND({Done} = 1, {Price} > 1)', 'AND({Done} = TRUE(), {Price} > 1)'], ['{Done} = {Count}', '{Done} + 0 = {Count}'],
  ['{Price} > 1 = {Count}', '({Price} > 1) + 0 = {Count}'], ['REGEX_MATCH({Name}, "a") = 1', 'REGEX_MATCH({Name}, "a") = TRUE()'],
  ['{Price} = 0', '{Price} + 0 = 0'], ['{Price} = BLANK()', '{Price} + 0 = 0'], ['BLANK() != {Price}', '0 != {Price} + 0'], ['{Price} != 0.0', '{Price} + 0 != 0.0'], ['{Price} * 2 = 0', '{Price} * 2 = 0'], ['{Price} * 2 = BLANK()', '{Price} * 2 = 0'],
  ['IF({Count} = 0, "none", {Count})', 'IF({Count} + 0 = 0, "none", {Count})'], ['0 = {Price} = {Count}', '(0 = {Price} + 0) + 0 = {Count}'],
  ['FIND("a", {Name}, 0)', 'FIND("a", {Name}, 1)'], ['SEARCH("a", {Name}, 0)', 'SEARCH("a", {Name}, 1)'],
  ['REGEX_MATCH({Name}, "\\d+")', 'REGEX_MATCH({Name}, "\\\\d+")'], ['REGEX_REPLACE({Name}, "\\s\\w", "\\n")', 'REGEX_REPLACE({Name}, "\\\\s\\\\w", "\\n")'],
  ['{Price} // before tax', '{Price}'], ['// the price\n{Price} * 2', '{Price} * 2'], ['{Price} /* net */ * 2', '{Price}   * 2'], ['/* a\nb */ {Done} = 1 /* c */', '{Done} = TRUE()'],
];
const REFUSED: [string, RegExp][] = [
  ['', /ends too early/], ['1 +', /ends too early/], ['(1', /closing bracket/], ['LEN({Name}', /closing bracket/], ['1 2', /missing/], ['{Name} {Notes}', /missing/], ['IF(,1)', /value is missing/], ['"open', /not closed/], ['{Name', /not closed/], ['1 % 2', /“%”/], ['2 ^ 3', /“\^”/],
  ['“smart”', /““”/], ['{Gone}', /names a field/], ['Name', /“Name” means/], ['values', /“values” means/], ['SUM(values)', /“values” means/], ['MAGIC({Name})', /no function MAGIC/], ['ROMAN(5)', /no function ROMAN/], ['LEFT({Name})', /LEFT takes 2 values/], ['IF({Done})', /IF takes 2 to 3/],
  ['NOW(1)', /NOW takes 0/], ['SWITCH({Name}, "a")', /SWITCH takes at least 3/], ["DATETIME_FORMAT({Due}, 'Mo')", /“Mo”/], ["DATETIME_FORMAT({Due}, 'dd')", /“dd”/], ["DATETIME_FORMAT({Due}, 'GGGG-[W]WW')", /“GGGG”/], ["DATETIME_FORMAT({Due}, 'e')", /“e”/], ["DATETIME_FORMAT({Due}, 'lll')", /“lll”/],
  ["DATETIME_FORMAT({Due}, 'SSSS')", /“SSSS”/], ["DATETIME_PARSE({Name}, 'Do MMM YYYY')", /“Do”/], ["DATETIME_PARSE({Name}, 'X')", /“X”/], ["DATEADD({Due}, 1, 'fortnights')", /unit “fortnights”/], ["DATETIME_DIFF({Due}, {Start}, 'decades')", /unit “decades”/], [`${'('.repeat(200)}1${')'.repeat(200)}`, /nested/],
  ['1'.repeat(100_001), /too long/], [Array.from({ length: 1200 }, () => '1').join('+'), /too long/],
];

describe('a formula of Airtable', () => {
  it('has more than 150 examples', () => { expect(SAME.length + CHANGED.length + REFUSED.length).toBeGreaterThan(200); });
  it.each(SAME)('stays as it is: %s', (formula) => { expect(translated(formula)).toBe(formula); });
  it.each(CHANGED)('%s becomes %s', (formula, here) => { expect(translated(formula)).toBe(here); });
  it.each(REFUSED)('is refused: %.40s', (formula, why) => { expect(translated(formula)).toMatch(/^✗ /); expect(translated(formula)).toMatch(why); });
  it('is always one that our own parser reads', () => {
    for (const formula of [...SAME, ...CHANGED.map(([one]) => one)]) expect(() => parseFormula(withIds(translated(formula))), formula).not.toThrow();
  });
  it('of a rollup only knows the values', () => {
    for (const formula of ['SUM(values)', 'ARRAYJOIN(ARRAYUNIQUE(values), ", ")', 'IF(COUNTA(values) > 0, "some")', 'MAX(VALUES)']) expect(translated(formula, true)).toBe(formula);
    expect(translated('SUM({Price})', true)).toMatch(/names a field/);
    expect(translated('RECORD_ID()', true)).toMatch(/no function/);
  });
  it('says what somebody should know, and whether the time zone matters', () => {
    const of = (formula: string) => translate(withIds(formula), { fieldKind: () => 'date', isRollup: false });
    expect(of('RECORD_ID() // where')).toMatchObject({ notes: [expect.stringContaining('RECORD_ID'), expect.stringContaining('remarks')], needsZone: false });
    expect(of(`{${idOf('Due')}}`)).toMatchObject({ notes: [], needsZone: false });
    expect(of('IF({Due}, DATEADD({Due}, 1, "days"))')).toMatchObject({ needsZone: true });
  });
  it('is read quickly, however it is made', () => {
    const began = performance.now();
    for (const formula of ['{Name}+'.repeat(999) + '1', 'IF({Done}=1,'.repeat(90) + '1' + ')'.repeat(90), '"'.padEnd(90_000, '\\a') + '"', '/*'.repeat(40_000)]) translated(formula);
    expect(performance.now() - began).toBeLessThan(2000);
  });
});
