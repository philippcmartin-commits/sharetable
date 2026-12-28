import { describe, expect, it } from 'vitest';
import { decodeFile, fileSizeProblem, MAX_FILE_BYTES, separatorOf } from '../../src/importing/readFile.ts';

describe('reading a chosen file', () => {
  it('allows a file up to 50 MB', () => {
    expect(fileSizeProblem({ size: MAX_FILE_BYTES })).toBeNull();
    expect(fileSizeProblem({ size: MAX_FILE_BYTES - 1 })).toBeNull();
  });

  it('refuses a file over 50 MB and says what to do', () => {
    expect(fileSizeProblem({ size: MAX_FILE_BYTES + 1 })).toBe('This file is larger than 50 MB. Choose a smaller file.');
  });

  it('decodes bytes through the shared decoder', () => {
    expect(decodeFile(new TextEncoder().encode('a,b\n1,2'))).toEqual({ text: 'a,b\n1,2', encoding: 'utf8', note: null });
  });

  it('finds the separator', () => {
    expect(separatorOf('a;b\n1;2')).toBe(';');
  });
});
