import { describe, expect, it } from 'vitest';
import { groupSecret, recoveryFileText } from '../../src/account/codes.ts';

describe('codes', () => {
  it('groups the secret in fours', () => {
    expect(groupSecret('ABCDEFGHIJ')).toBe('ABCD EFGH IJ');
    expect(groupSecret('ABCD')).toBe('ABCD');
  });

  it('writes the recovery codes file', () => {
    expect(recoveryFileText(['AAAA-BBBB', 'CCCC-DDDD'])).toBe(
      'ShareTable recovery codes\nEach code signs you in once.\n\nAAAA-BBBB\nCCCC-DDDD\n',
    );
  });
});
