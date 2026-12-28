import { describe, expect, it } from 'vitest';
import { addressIn, addressOf } from '../../src/fields/addresses.ts';
import { textOf } from '../../src/fields/format.ts';
import type { Item, Look } from '../../src/fields/look.ts';

const berlin = { timeZone: 'Europe/Berlin' };
describe('a value as text', () => {
  it.each<[Item, Look, string]>([
    [1234.5, { as: 'number', precision: 2 }, '1,234.50'], [1234.5678, { as: 'number', precision: null }, '1,234.5678'], [0.1 + 0.2, { as: 'number', precision: null }, '0.3'], [-0.001, { as: 'number', precision: 2 }, '0.00'], [-5, { as: 'number', precision: 0 }, '-5'],
    [-1234.5, { as: 'currency', precision: 2, symbol: '€' }, '-€1,234.50'], [3, { as: 'currency', precision: 0, symbol: 'CHF ' }, 'CHF 3'], [0.256, { as: 'percent', precision: 1 }, '25.6%'], [0.07, { as: 'percent', precision: 0 }, '7%'], [1.005, { as: 'percent', precision: 1 }, '100.5%'],
    [5400, { as: 'duration', format: 'h:mm' }, '1:30'], [59.99, { as: 'duration', format: 'h:mm:ss' }, '0:01:00'], [-90, { as: 'duration', format: 'h:mm:ss' }, '-0:01:30'], [3599.96, { as: 'duration', format: 'h:mm:ss.S' }, '1:00:00.0'], [61.5, { as: 'duration', format: 'h:mm:ss.S' }, '0:01:01.5'], [360_000, { as: 'duration', format: 'h:mm' }, '100:00'],
    ['2026-12-25', { as: 'date', format: 'iso' }, '2026-12-25'], ['2026-12-05', { as: 'date', format: 'us' }, '12/5/2026'], ['2026-12-05', { as: 'date', format: 'european' }, '5/12/2026'], ['2026-12-25', { as: 'date', format: 'friendly' }, 'December 25, 2026'], ['0800-01-01', { as: 'date', format: 'iso' }, '0800-01-01'],
    ['2026-12-31T23:30:00.000Z', { as: 'date', format: 'iso', ...berlin }, '2027-01-01'], ['2026-12-31T23:30:00.000Z', { as: 'dateTime', format: 'iso', hour12: false, ...berlin }, '2027-01-01 00:30'], ['2026-07-01T12:05:00.000Z', { as: 'dateTime', format: 'us', hour12: true, ...berlin }, '7/1/2026 2:05pm'],
    [{ id: 'rec1', name: '' } as Item, { as: 'record' }, 'Unnamed record'], [true, { as: 'checkbox' }, 'checked'], [{ error: 'DIV_ZERO', message: 'x' }, { as: 'number', precision: 0 }, '#ERROR'], [3, { as: 'rating', max: 5 }, '3'],
  ])('%j as %j', (item, look, text) => { expect(textOf(item, look)).toBe(text); });
});
describe('the address of a link', () => {
  it.each([
    ['example.com/a b', 'url', null], ['example.com/a', 'url', 'https://example.com/a'], ['http://example.com', 'url', 'http://example.com/'], ['javascript:alert(1)', 'url', null], [' javascript:alert(1)', 'url', null], ['data:text/html,x', 'url', null], ['hello', 'url', null],
    ['ada@example.com', 'email', 'mailto:ada@example.com'], ['ada@example.com?bcc=eve@example.com', 'email', null], ['not an address', 'email', null], ['+49 (30) 12-34', 'phone', 'tel:+49301234'], ['call me', 'phone', null],
  ] as const)('%s', (text, as, address) => { expect(addressIn(text, { as })).toBe(address); });
});
describe('an address that a formula or a lookup made', () => {
  const found: Look = { as: 'text', isFound: true };
  it.each([
    ['https://example.com/a?b=1', 'https://example.com/a?b=1'], ['HTTP://example.com', 'http://example.com/'], ['mailto:ada@example.com?subject=Hello', 'mailto:ada@example.com?subject=Hello'],
    ['example.com', null], ['see https://example.com', null], ['https://example.com and more', null], ['https://', null], ['mailto:', null],
    ['javascript:alert(1)', null], ['java\nscript:alert(1)', null], ['data:text/html,x', null], ['file:///c:/x', null], ['https:alert(1)', null],
  ])('%s', (text, address) => { expect(addressIn(text, found)).toBe(address); });
  it('is only text where somebody typed it as text', () => { expect(addressIn('https://example.com', { as: 'text' })).toBeNull(); });
  it('is offered by a menu if it is the only one', () => {
    const item = (value: string) => ({ linkedRecordId: 'recA', value }) as never;
    expect([addressOf([item('https://a.example')], found), addressOf([item('https://a.example'), item('https://b.example')], found), addressOf(null, found)]).toEqual(['https://a.example/', null, null]);
  });
});
