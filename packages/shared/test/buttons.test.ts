import { expect, it } from 'vitest';
import { fieldInputSchema, isWorkedOut, newId, safeAddress } from '../src/index.ts';

it('only addresses that lead somewhere are safe to open', () => {
  expect(['https://maps.example/?q=a b', 'HTTP://example.com', 'mailto:kim@example.com', 'tel:+4930123'].map(safeAddress))
    .toEqual(['https://maps.example/?q=a%20b', 'http://example.com/', 'mailto:kim@example.com', 'tel:+4930123']);
  for (const text of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///c:/x', 'blob:https://example.com/1', 'example.com', '/here', '//example.com', '', 'https://bank.example@other.example/', 'https://a:b@other.example']) {
    expect(safeAddress(text), text).toBeNull();
  }
});
it('a button starts something or opens something, and those from before stay valid', () => {
  const button = (options: object) => fieldInputSchema.safeParse({ name: 'Go', type: 'button', options: { label: 'Go', color: 'blue', ...options } });
  const address = { formula: '"https://example.com"' };
  const automationId = newId('automation');
  expect([{ automationId: null }, { automationId }, { automationId: null, address }].map((one) => button(one).success)).toEqual([true, true, true]);
  expect(button({ automationId, address }).error?.issues[0]?.message).toBe('A button either starts an automation or opens an address');
  expect([{}, { address: null }, { address }].map((options) => isWorkedOut({ type: 'button', options }))).toEqual([false, false, true]);
});
