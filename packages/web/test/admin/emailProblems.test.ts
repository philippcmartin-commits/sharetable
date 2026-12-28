import { describe, expect, it } from 'vitest';
import { MAIL_PROBLEMS } from '@sharetable/shared';
import { MAIL_PROBLEM_TEXTS, mailProblemText } from '../../src/admin/EmailProblems.ts';

describe('mail problem sentences', () => {
  it('has one plain sentence for every problem', () => {
    expect(Object.keys(MAIL_PROBLEM_TEXTS).sort()).toEqual([...MAIL_PROBLEMS].sort());
    for (const problem of MAIL_PROBLEMS) {
      const text = MAIL_PROBLEM_TEXTS[problem];
      expect(text.length).toBeGreaterThan(10);
      expect(text.endsWith('.')).toBe(true);
      expect(text).not.toContain('!');
      expect(text).not.toContain('\n');
    }
  });

  it('adds the number of the mail server in brackets when there is one', () => {
    expect(mailProblemText('signInRefused', null)).toBe('The mail server refused the sign-in. Check the user name and the password.');
    expect(mailProblemText('signInRefused', 535)).toBe('The mail server refused the sign-in. Check the user name and the password. (535)');
    expect(mailProblemText('stopped', 421)).toBe('The sending was stopped. Try again later. (421)');
    expect(MAIL_PROBLEM_TEXTS.cannotConnect).toBe('The mail server cannot be reached. Check the host, the port and that the server is running.');
  });
});
