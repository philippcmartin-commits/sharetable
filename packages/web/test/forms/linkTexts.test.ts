import { describe, expect, it } from 'vitest';
import { addressFor, answersText, endOfDay, isOnlyHere, lastDay, stateOf, warningsFor } from '../../src/forms/links/linkTexts.ts';

const nothing = { records: [], renamed: [], missing: [] };
describe('a link to a form', () => {
  it('is open up to the end of its last day', () => {
    expect(new Date(endOfDay('2026-12-31')).getTime()).toBe(new Date(2027, 0, 1).getTime());
    // Also on the day when the clock changes.
    expect(['2026-12-31', '2026-03-29', '2028-02-29'].map((day) => lastDay(endOfDay(day)))).toEqual(['2026-12-31', '2026-03-29', '2028-02-29']);
  });
  it('says how many answers came', () => {
    expect([[1, null], [3, null], [1, 10]].map(([answers, mostAnswers]) => answersText({ answers: answers ?? 0, mostAnswers: mostAnswers ?? null }))).toEqual(['1 answer', '3 answers', '1 of at most 10 answers']);
  });
  it('says whether it is open. Switched off counts more than any other reason', () => {
    expect(stateOf({ isOn: true, problem: null })).toEqual({ text: 'Open', isOpen: true });
    expect(stateOf({ isOn: true, problem: 'Its time is over' })).toEqual({ text: 'Closed. Its time is over.', isOpen: false });
    expect(stateOf({ isOn: false, problem: 'Its time is over' })).toEqual({ text: 'Switched off', isOpen: false });
  });
  it('has its secret behind the "#", which is never sent', () => { expect(new URL(addressFor('https://a.example', 'abc'))).toMatchObject({ hash: '#abc', search: '', pathname: '/f' }); });
  it('knows an address that only works on this computer', () => { expect(['localhost', '127.0.0.1', '[::1]', '192.168.1.5', 'localhost.example.com'].map(isOnlyHere)).toEqual([true, true, true, false, false]); });
  it('warns with the names of the fields, and only if there is something to warn of', () => {
    expect(warningsFor(nothing)).toEqual([]);
    const [records, renamed, missing] = warningsFor({ records: [{ name: 'Company', table: 'Clients' }], renamed: ['Internal note'], missing: ['Lead'] });
    expect(records).toContain('“Company” shows Clients');
    expect(renamed).toContain('Internal note');
    expect(missing).toContain('Lead needs an answer');
  });
});
