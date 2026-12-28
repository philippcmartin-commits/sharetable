import { expect, it } from 'vitest';
import { VIEW_LINK } from '@sharetable/shared';
import { addressOf, endOf, endText, fieldText, lastDayOf, openedText, stateOf, suggestedDay } from '../../../src/interfaces/share/links/linkWords.ts';

it('suggests a last day and is open until it is over', () => {
  expect(suggestedDay(new Date(2026, 11, 27, 23, 30))).toBe('2027-03-27');
  expect(VIEW_LINK.days).toBe(90);
  // Over the change of the clocks and of the year too.
  for (const day of ['2027-03-28', '2026-12-31', '2028-02-29']) expect(lastDayOf(endOf(day))).toBe(day);
  expect(new Date(endOf('2026-12-31')).getTime()).toBe(new Date(2027, 0, 1).getTime());
});
it('says how a link is', () => {
  expect([stateOf({ isOn: false, problem: null }), stateOf({ isOn: true, problem: 'Its time is over' }), stateOf({ isOn: true, problem: null })]).toEqual([
    { text: 'Switched off', isOpen: false }, { text: 'Closed. Its time is over.', isOpen: false }, { text: 'Open', isOpen: true }]);
  expect([0, 1, 7].map((opened) => openedText({ opened }))).toEqual(['never opened', 'opened once', 'opened 7 times']);
  expect(endText({ expiresAt: null })).toBe('without an end');
});
it('names what flows into a field, and keeps the secret behind "#"', () => {
  expect([fieldText({ name: 'Title', drawsOn: [] }), fieldText({ name: 'Margin', drawsOn: ['Cost', 'Price'] })]).toEqual(['Title', 'Margin (made from Cost and Price)']);
  expect(addressOf('https://studio.example', 'abc')).toBe('https://studio.example/v#abc');
});
