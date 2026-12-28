import { expect, it } from 'vitest';
import type { Kind } from '../../../src/moving/baserow/formulas/functions.ts';
import { Untranslatable } from '../../../src/moving/baserow/formulas/parse.ts';
import { translate } from '../../../src/moving/baserow/formulas/translate.ts';
import { parseFormula } from '../../../src/formula/parse.ts';

const KINDS: Record<string, Kind> = { Text: 'text', "It's": 'text', Number: 'number', Other: 'number', Yes: 'boolean', Day: 'date', Until: 'date', List: 'list', Time: 'duration', Odd: 'unknown' };
const names = {
  field: (name: string) => { const kind = KINDS[name]; if (!kind) throw new Untranslatable('It names a field that is not there'); return { id: name === "It's" ? 'Its' : name, kind }; },
  lookup: (link: string, name: string) => (link === 'Tasks' && name === 'Hours' ? 'List' : null),
};
const ours = (source: string): string => { const result = translate(source, names); return result.type === 'formula' ? result.formula : JSON.stringify(result); };

it.each([
  ["field('Number') + 1 * 2", '({Number} + (1 * 2))'], ["(field('Number') + 1) * 2", '(({Number} + 1) * 2)'], ['7 % 2', 'MOD(7, 2)'], ["field('Number') - 1 - 2", '(({Number} - 1) - 2)'], ["-field('Number')", '(0 - {Number})'],
  ["field('Text') + ' €'", '({Text} & " €")'], ["concat('a \\'b\\' \"c\"', field('It\\'s'))", 'CONCATENATE("a \'b\' \\"c\\"", {Its})'], ["CONCAT('\\\\', field('Text'))", 'CONCATENATE("\\\\", {Text})'],
  ["field('Day') + date_interval('3 days')", 'DATEADD({Day}, 3, "days")'], ["date_interval('1 year') + field('Day')", 'DATEADD({Day}, 1, "years")'], ["field('Day') - date_interval('1 month')", 'DATEADD({Day}, -1, "months")'],
  ["field('Until') - field('Day')", 'DATETIME_DIFF({Until}, {Day}, "seconds")'], ["date_diff('day', field('Day'), field('Until'))", 'DATETIME_DIFF({Until}, {Day}, "days")'],
  ["if(field('Yes') && field('Number') >= 2 || false, 'a', 'b')", 'IF(OR(AND({Yes}, ({Number} >= 2)), FALSE()), "a", "b")'], ["isblank(field('Text'))", '({Text} = BLANK())'], ["when_empty(field('Text'), 'none')", 'IF({Text} = BLANK(), "none", {Text})'],
  ["contains(field('Text'), 'x')", '(FIND("x", {Text}) > 0)'], ["replace(field('Text'), 'a', 'b')", 'SUBSTITUTE({Text}, "a", "b")'], ["even(field('Number'))", '(MOD({Number}, 2) = 0)'], ["greatest(field('Number'), 3)", 'MAX({Number}, 3)'],
  ["datetime_format(field('Day'), 'DD.MM.YYYY HH24:MI')", 'DATETIME_FORMAT({Day}, "DD.MM.YYYY HH:mm")'], ["sum(field('List'))", 'SUM({List})'], ["join(field('List'), ' + ')", 'ARRAYJOIN({List}, " + ")'],
  ["sum(lookup('Tasks', 'Hours')) / 2", '(SUM({List}) / 2)'], ["sum(lookup('Tasks', 'Hours'))", '{"type":"rollup","link":"Tasks","target":"Hours","formula":"SUM(values)"}'], ["lookup('Tasks', 'Hours')", '{"type":"lookup","link":"Tasks","target":"Hours"}'],
])('%s', (source, formula) => {
  expect(ours(source)).toBe(formula);
  if (!formula.startsWith('{"')) expect(() => parseFormula(formula)).not.toThrow();
});

it.each([
  ["field('Text') + 1", /no number here/], ["field('Odd') * 2", /no number here/], ["greatest(field('Day'), field('Until'))", /only possible with numbers/], ["sum(field('Number'))", /no list here/], ["join(field('Text'), '')", /no list/],
  ["sum(filter(lookup('Tasks', 'Hours'), true))", /“filter”/], ["max(lookup('Tasks', 'Other')) + 1", /reads another table/], ['row_id()', /“row_id”/], ['constructor()', /“constructor”/], ["date_interval('1 day')", /period of time/],
  ["concat(date_interval('1 day'), 'x')", /something else than moving/], ["field('Day') + date_interval('soon')", /can’t be read/], ["field('Day') + date_interval('1 blink')", /unit of time/], ["datetime_format(field('Day'), 'FMMonth')", /format for dates/],
  ["datetime_format(field('Day'), field('Text'))", /works out the format/], ["field('Nothing')", /not there/], ['round(1)', /another number of values/], ['1 +', /not complete/], ['(1', /not complete/], ['1 1', /not complete/], ['1 ; 2', /no meaning/], ["'open", /no meaning/], ['', /not complete/],
  ['('.repeat(5000), /nested too deep/], [Array.from({ length: 3000 }, () => '1').join('+'), /too long/], [`'${'x'.repeat(20_001)}'`, /too long/],
])('refuses %.60s', (source, why) => { expect(() => translate(source, names)).toThrow(why); expect(() => translate(source, names)).toThrow(Untranslatable); });
