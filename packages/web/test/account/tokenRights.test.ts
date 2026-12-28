import { TOKEN_RIGHTS } from '@sharetable/shared';
import type { ChosenTableView, TokenRight } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { PRESET_TEXTS, RIGHT_TEXTS, presetOf, reachLines, rightsFor, rightsText, tableRightsText, withRight, withWriting } from '../../src/account/tokenRights.ts';

it('takes scripts away with the right to change, and doesn\'t bring them back by itself', () => {
  const all = { canWrite: true, canWriteScripts: true };
  expect(withWriting(all, true)).toEqual(all);
  expect(withWriting(all, false)).toEqual({ canWrite: false, canWriteScripts: false });
  expect(withWriting(withWriting(all, false), true)).toEqual({ canWrite: true, canWriteScripts: false });
});
it('says what a token may do', () => {
  expect([[false, false], [true, false], [true, true]].map(([canWrite = false, canWriteScripts = false]) => rightsText({ canWrite, canWriteScripts }))).toEqual(['Read only', 'May change things', 'May change things and write scripts']);
});

describe('the rights in one table', () => {
  it('has a line for every right, and finds each preset again', () => {
    expect(RIGHT_TEXTS.map(({ right }) => right)).toEqual([...TOKEN_RIGHTS]);
    for (const [preset] of PRESET_TEXTS) if (preset !== 'own') expect(presetOf(rightsFor(preset, ['read', 'files']))).toBe(preset);
    expect(presetOf(['read', 'comments'])).toBe('own');
    expect(rightsFor('own', ['read', 'create', 'change', 'delete'])).toEqual(['read', 'create', 'change', 'delete']);
    expect(rightsFor('own', [])).toEqual(['read']);
  });
  it('brings reading along with everything but adding, and takes it all away with reading', () => {
    expect(withRight([], 'create', true)).toEqual(['create']);
    expect(withRight(['create'], 'delete', true)).toEqual(['read', 'create', 'delete']);
    expect(withRight(['read', 'create', 'change', 'files'], 'read', false)).toEqual(['create']);
    expect(withRight(['read'], 'read', false)).toEqual([]);
  });
  it.each<[TokenRight[], string]>([
    [['read'], 'only read'], [['create'], 'only add'], [['read', 'create', 'change', 'delete'], 'read and write'],
    [['read', 'create', 'change', 'delete', 'comments', 'files'], 'read and write, comments, files'], [['read', 'create'], 'read, add'], [['read', 'structure'], 'read, structure'],
  ])('%j reads as "%s"', (rights, text) => { expect(tableRightsText(rights)).toBe(text); });
});

it('sums a token up: a line for whole bases, and one for each base with single tables', () => {
  const table = (tableName: string | null, rights: TokenRight[], baseId = 'app1', baseName: string | null = 'Productions') => ({ tableId: `tbl${tableName}`, tableName, rights, baseId, baseName }) as ChosenTableView;
  const reads = { canWrite: false, canWriteScripts: false };
  expect(reachLines({ ...reads, bases: [], tables: [table('Clients', ['read']), table('Films', ['create'], 'app2', 'Studio'), table('Projects', ['read', 'create', 'change', 'delete'])] }))
    .toEqual(['Productions: Clients (only read), Projects (read and write)', 'Studio: Films (only add)']);
  expect(reachLines({ canWrite: true, canWriteScripts: false, bases: ['Office'], tables: [table('Clients', ['read'])] })).toEqual(['Office · May change things', 'Productions: Clients (only read)']);
  expect(reachLines({ ...reads, bases: [null], tables: [table(null, ['read'], 'app3', null)] })).toEqual(['A base you cannot open · Read only', 'A base you cannot open: A table you cannot open (only read)']);
  expect(reachLines({ ...reads, bases: [], tables: [] })).toHaveLength(1);
});
