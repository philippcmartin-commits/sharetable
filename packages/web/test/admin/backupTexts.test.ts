import { describe, expect, it } from 'vitest';
import { hourText, keepOf, leftOutText, missingText, passwordProblem, waitingText } from '../../src/admin/backupTexts.ts';
import { warningPlace, withWarningRead } from '../../src/inbox/warnings.ts';

describe('the words about backups', () => {
  it('names what a backup without a password lacks, and nothing if nothing is missing', () => {
    expect(leftOutText(null)).toBeNull();
    expect(leftOutText({ secrets: 0, mailPassword: false, secondFactors: 0 })).toBeNull();
    expect(leftOutText({ secrets: 2, mailPassword: true, secondFactors: 1 })).toContain('2 secrets of scripts, the password of the mail server and 1 authenticator app');
  });
  it('counts in the singular too', () => {
    expect([missingText(1), missingText(2)].map((text) => text.split(' in the')[0])).toEqual(['One file of a cell was missing or changed', '2 files of cells were missing or changed']);
    expect([0, 1, 5].map(waitingText)).toEqual(['Emails and backups', '1 automation, emails and backups', '5 automations, emails and backups']);
  });
  it('takes only what the server would take', () => {
    expect(['2', '14', '365'].map(keepOf)).toEqual([2, 14, 365]);
    for (const wrong of ['', '1', '366', '2.5', 'x']) expect(keepOf(wrong), wrong).toBeNull();
    expect(hourText(2)).toBe('02:00');
    expect(passwordProblem('short', 'short')).toContain('12');
    expect(passwordProblem('long enough words', 'long enough word')).toContain('not the same');
    expect(passwordProblem('long enough words', 'long enough words')).toBeNull();
  });
  it('marks one warning or all as read', () => {
    const warning = (id: string) => ({ id, kind: 'lowSpace' as const, path: null, since: 't', unread: true });
    expect(withWarningRead([warning('a'), warning('b')], 'a').map(({ unread }) => unread)).toEqual([false, true]);
    expect(withWarningRead([warning('a'), warning('b')], null).map(({ unread }) => unread)).toEqual([false, false]);
    expect([warningPlace(warning('a')), warningPlace({ kind: 'noCopy', path: null }), warningPlace({ kind: 'lowSpace', path: 'E:\\' })]).toEqual(['The disk with the data', 'All folders', 'E:\\']);
  });
});
