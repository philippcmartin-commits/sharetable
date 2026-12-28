import { describe, expect, it } from 'vitest';
import type { BaserowLook } from '@sharetable/shared';
import { ApiError } from '../../src/api/ApiError.ts';
import { COUNTED } from '../../src/moving/arrival/reportTexts.ts';
import { automationsText, cantStart, commentTime, mayComment, recordTime, tokenProblem } from '../../src/movingIn/airtable/airtableTexts.ts';
import { agreedHosts, databaseText, loginOf, missingIn, NOTHING_ENTERED, unanswered } from '../../src/movingIn/baserow/baserowTexts.ts';
import { kindProblem } from '../../src/movingIn/files/fileKind.ts';
import { countsIn, fromText } from '../../src/movingIn/files/parcelTexts.ts';
import { helpful } from '../../src/movingIn/problems.ts';

const SECRET = 'patInvented00001.0123456789abcdef';
const may = (records: boolean | null, comments: boolean | null) => ({ mayRead: { records, comments } }) as Parameters<typeof cantStart>[0];
describe('Airtable', () => {
  it('knows a token that can’t be one, and never repeats it', () => {
    expect([tokenProblem(` ${SECRET}\n`), tokenProblem('  ')]).toEqual([null, 'Paste the token here.']);
    for (const wrong of ['pat123', `${SECRET} ${SECRET}`, `Bearer ${SECRET}`, 'pät0123456789', 'a'.repeat(201)]) {
      expect(tokenProblem(wrong)).toContain('not a whole token');
      expect(tokenProblem(wrong)).not.toContain(wrong);
    }
  });
  it('says about automations what is known, and that nothing is', () => {
    expect(automationsText(null)).toContain('nobody can say here how many');
    expect(automationsText(0)).toBe('The base has no automations.');
    expect(automationsText(1)).toBe('1 automation comes along, switched off, as far as it is not listed below.');
    expect(automationsText(3)).toBe('3 automations come along, switched off, as far as they are not listed below.');
  });
  it('works out the time for comments', () => {
    expect(commentTime(4)).toContain('about 4 minutes.');
    expect(commentTime(50)).toContain('about 1 minute.');
    expect(recordTime(400)).toContain('about 400 records a second');
  });
  it('starts unless the token surely can’t read records', () => {
    expect([cantStart(may(true, null)), cantStart(may(null, null))]).toEqual([null, null]);
    expect(cantStart(may(false, true))).toContain('data.records:read');
    expect([true, null, false].map((comments) => mayComment(may(true, comments)))).toEqual([true, true, false]);
  });
});
describe('Baserow', () => {
  const entered = { address: 'https://baserow.example', kind: 'password', token: ' tok ', email: ' a@example.com ', password: ' secret ' } as const;
  it('sends only the login that was chosen, and a password as it is', () => {
    expect(loginOf(entered)).toEqual({ kind: 'password', email: 'a@example.com', password: ' secret ' });
    expect(loginOf({ ...entered, kind: 'token' })).toEqual({ kind: 'token', token: 'tok' });
  });
  it('says beside each field what is missing, for the chosen login only', () => {
    expect(Object.keys(missingIn(NOTHING_ENTERED))).toEqual(['address', 'email', 'password']);
    expect(Object.keys(missingIn({ ...NOTHING_ENTERED, kind: 'token' }))).toEqual(['address', 'token']);
    expect(missingIn(entered)).toEqual({});
    expect(missingIn({ ...entered, kind: 'token', token: 'two words' }).token).toBe('This is not a token. It is one word without spaces.');
  });
  it('never takes silence, or a yes to another server, for a yes', () => {
    expect(unanswered(['a.example', 'b.example'], { 'a.example': false })).toEqual(['b.example']);
    expect(agreedHosts(['a.example', 'b.example', 'c.example'], { 'a.example': true, 'b.example': false, 'old.example': true })).toEqual(['a.example']);
  });
  it('names a database', () => {
    const database = (more: object) => databaseText({ id: 1, name: 'Studio', workspace: 'North', tables: 2, ...more } as BaserowLook['databases'][number]);
    expect([database({}), database({ workspace: null, tables: 1, name: '' })]).toEqual(['Studio in North (2 tables)', 'Without a name (1 table)']);
  });
});
describe('files', () => {
  const file = (bytes: readonly number[]): File => new File([new Uint8Array(bytes)], 'x');
  const zip = [0x50, 0x4b, 3, 4, 9];
  it('are told apart by what they begin with', async () => {
    expect([await kindProblem(file(zip), 'zip'), await kindProblem(file([65, 44, 66]), 'csv'), await kindProblem(file([0x50, 0x4b, 5, 6]), 'zip')]).toEqual([null, null, null]);
    expect(await kindProblem(file(zip), 'csv')).toBe('This is a ZIP file. Unpack it first, and take a CSV file out of it. For a ZIP file of ShareTable go back and choose that.');
    expect(await kindProblem(file([65, 44, 66]), 'zip')).toContain('not a ZIP file');
    expect(await kindProblem(file([]), 'csv')).toBe('This file is empty.');
    expect(await kindProblem({ size: 3, name: 'a.csv', slice: () => { throw new Error('gone'); } }, 'csv')).toContain('Choose it again');
  });
  it('say what is in them, also with nonsense for a day', () => {
    expect(fromText({ name: 'Films', from: { program: 'ShareTable', readAt: 'never' } })).toBe('The base “Films”, written by ShareTable.');
    expect(fromText({ name: '', from: { program: '', readAt: '2026-12-01T10:00:00Z' } })).toMatch(/^The base “without a name”, written by an unknown program on .*2026.*\.$/);
    expect(countsIn({ records: 40, tables: 2, files: 0, people: 1 }, COUNTED)).toBe('Tables: 2, Records: 40, People: 1.');
    expect(countsIn({}, COUNTED)).toBe('');
  });
});
describe('errors', () => {
  const text = (code: ApiError['code'], message: string, retryAfter: number | null = null): string => (helpful(new ApiError(code, message, ['token'], retryAfter)) as ApiError).message;
  it('say what to do and that nothing is lost', () => {
    expect(text('offline', 'x')).toBe('The server can’t be reached. What you entered stays here. Try again in a moment.');
    expect(text('busy', 'Too much is going on', 20)).toBe('Too much is going on. What you entered stays here. Try again in 20 seconds.');
    expect(text('tooManyRequests', 'Slow down.', 200)).toBe('Slow down. What you entered stays here. Try again in 4 minutes.');
    expect(text('conflict', 'One import is running already')).toBe('One import is running already.');
  });
  it('keep their code and place, so the message finds its field', () => { expect(helpful(new ApiError('invalidValue', 'No', ['token'], null))).toMatchObject({ code: 'invalidValue', path: ['token'] }); });
});
