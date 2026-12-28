import { describe, expect, it } from 'vitest';
import { fitsType, isNumberText, suggestType } from '../../src/csv/guessTypes.ts';

describe('number text', () => {
  it.each([
    ['0', true], ['5', true], ['-3', true], ['0.5', true], ['-.5', true], ['123456789012345', true],
    ['007', false], ['-007', false], ['00', false], ['+3', false], ['1234567890123456', false],
    ['1,234', false], ['1.2.3', false], ['abc', false], ['1e5', false], ['', false], [' 5 ', false],
  ] as const)('%j is %s', (text, expected) => {
    expect(isNumberText(text)).toBe(expected);
  });
});

describe('values that fit a type', () => {
  it.each([
    ['checkbox', 'yes', {}, true], ['checkbox', 'No', {}, true], ['checkbox', 'x', {}, true],
    ['checkbox', '0', {}, true], ['checkbox', 'maybe', {}, false], ['checkbox', '', {}, true],
    ['number', '15', {}, true], ['number', '007', {}, false], ['number', '+4', {}, false],
    ['date', '2026-12-25', {}, true], ['date', '2026-02-30', {}, false],
    ['date', '25/12/2026', { format: 'european' }, true], ['date', '25/12/2026', { format: 'us' }, false],
    ['date', '12/25/2026', { format: 'us' }, true],
    ['dateTime', '2026-12-25T14:30:00Z', {}, true], ['dateTime', '2026-12-25 14:30', {}, true],
    ['dateTime', '2026-12-25T25:00:00Z', {}, false], ['dateTime', '2026-12-25', {}, false],
    ['email', 'a@b.co', {}, true], ['email', 'a@b', {}, false], ['email', 'a b@c.de', {}, false],
    ['url', 'https://example.com/x', {}, true], ['url', 'http://x', {}, true],
    ['url', 'example.com', {}, false], ['url', 'ftp://x', {}, false],
    ['singleSelect', 'a'.repeat(200), {}, true], ['singleSelect', 'a'.repeat(201), {}, false],
    ['currency', '€ 12.50', { symbol: '€' }, true], ['currency', '12.50', { symbol: '€' }, true],
    ['currency', 'abc', { symbol: '€' }, false],
    ['percent', '25%', {}, true], ['percent', '25', {}, true], ['percent', 'x', {}, false],
    ['duration', '1:30', {}, true], ['duration', '1:02:03.5', {}, true], ['duration', '1:75', {}, false],
    ['duration', 'soon', {}, false],
    ['rating', '3', { max: 5 }, true], ['rating', '6', { max: 5 }, false], ['rating', '3.5', { max: 5 }, false],
    ['text', 'anything', {}, true], ['text', 'one\ntwo', {}, false], ['longText', 'one\ntwo', {}, true],
    ['longText', 'a'.repeat(500), {}, true],
  ] as const)('%s fits %j', (type, value, options, expected) => {
    expect(fitsType(type, value, options)).toBe(expected);
  });
});

describe('suggested column types', () => {
  it.each([
    ['all empty', ['', ' ', ''], 'text'],
    ['checkboxes', ['true', 'No', 'x', '0'], 'checkbox'],
    ['only 1 and 0', ['1', '0', '1'], 'number'],
    ['1 and 0 beside a word', ['1', '0', 'no'], 'checkbox'],
    ['addresses of computers', ['192.168.100.200', '192.168.100.201'], 'text'],
    ['groups of a phone number', ['301 234 567', '301 234 568'], 'text'],
    ['two groups', ['301 234', '555 123'], 'text'],
    ['a list of three numbers', ['100,200,300'], 'text'],
    ['groups with decimals', ['1 234 567.5', '301 234 567'], 'number'],
    ['groups beside decimals', ['1,234,567', '12.5'], 'number'],
    ['groups below zero', ['-1,234,567', '1,234,567'], 'number'],
    ['groups as only numbers have them', ["1'234'567", "2'000"], 'number'],
    ['line breaks, even if there are few values', ['one\ntwo', 'one\ntwo', 'one\ntwo'], 'longText'],
    ['times with more digits than are kept', ['2026-01-02 10:00:00.123456', '2026-01-02T10:00:00.1234567890Z'], 'dateTime'],
    ['numbers', ['1', '2.5', '-3', '.5'], 'number'],
    ['leading zero keeps text', ['1', '007'], 'text'],
    ['plus sign keeps text', ['+2', '3'], 'text'],
    ['15 digits are a number', ['123456789012345', '1'], 'number'],
    ['16 digits are text', ['1234567890123456', '1'], 'text'],
    ['dates', ['2026-01-01', '2026-12-31'], 'date'],
    ['invalid date keeps text', ['2026-02-30', '2026-01-01'], 'text'],
    ['date and time', ['2026-01-01T10:00Z', '2026-01-02 11:30'], 'dateTime'],
    ['emails', ['a@b.co', 'c.d@e.fg'], 'email'],
    ['urls', ['https://a.test', 'http://b.test/x'], 'url'],
    ['mixed number and text', ['1', 'abc'], 'text'],
    ['repeated values are single choice', ['A', 'A', 'A', 'B', 'B', 'B'], 'singleSelect'],
    ['too few rows per value', ['A', 'B', 'A'], 'text'],
    ['long value keeps text', ['a'.repeat(61), 'a'.repeat(61), 'a'.repeat(61)], 'text'],
    ['line breaks make long text', ['one\ntwo', 'three\nfour', 'five\nsix'], 'longText'],
    ['over 200 chars makes long text', ['a'.repeat(201), 'b'.repeat(201), 'c'.repeat(201)], 'longText'],
    ['email wins over single choice', ['a@b.co', 'a@b.co', 'a@b.co'], 'email'],
    ['date wins over single choice', ['2026-01-01', '2026-01-01', '2026-01-01'], 'date'],
    ['date and time mixed with date stays text', ['2026-01-01', '2026-01-02T10:00Z'], 'text'],
  ] as const)('%s', (_name, values, expected) => {
    expect(suggestType(values)).toBe(expected);
  });

  it.each([['Is active', 'checkbox'], ['is_open', 'checkbox'], ['hasKey', 'checkbox'], ['Paid?', 'checkbox'], ['Done', 'checkbox'], ['Yes/No', 'checkbox'],
    ['Goals', 'number'], ['Issues', 'number'], ['Island', 'number'], ['Hash', 'number'], ['Donations', 'number'], ['', 'number']])('0 and 1 in “%s” are a %s', (name, type) => {
    expect(suggestType(['0', '1', '', '1'], undefined, name)).toBe(type);
  });

  it('allows 20 different single choice values', () => {
    const values = Array.from({ length: 20 }, (_, index) => [`V${index}`, `V${index}`, `V${index}`]).flat();
    expect(suggestType(values)).toBe('singleSelect');
  });

  it('refuses 21 different single choice values', () => {
    const values = Array.from({ length: 21 }, (_, index) => [`V${index}`, `V${index}`, `V${index}`]).flat();
    expect(suggestType(values)).toBe('text');
  });

  it('needs three rows per value on average', () => {
    expect(suggestType(['A', 'A', 'A', 'B', 'B', 'B'])).toBe('singleSelect');
    expect(suggestType(['A', 'A', 'A', 'B', 'B'])).toBe('text');
  });
});
