import { describe, expect, it } from 'vitest';
import type { CoveredTable, FilterGroup, Id, SharingAnswer } from '@sharetable/shared';
import { EMPTY, choicesOf, gapOf, planOf, shareBody, withGroup } from '../../../src/interfaces/share/draft.ts';
import type { Draft } from '../../../src/interfaces/share/draft.ts';

const filter = { match: 'all', items: [{ fieldId: 'fldA', operator: 'is', value: 'Acme' }] } as unknown as FilterGroup;
const table = (id: string, sees: CoveredTable['sees'], fixed = false): CoveredTable => ({ tableId: id as Id<'table'>, name: id, sees, as: 'records', totals: [], fixed });
const client = (more: Partial<Draft> = {}): Draft => ({ ...EMPTY, email: 'cleo@example.com', isClient: true, groupName: 'Acme', limits: { jobs: { sees: 'some', filter }, bills: { sees: 'all', filter: null } }, ...more });

describe('what is sent', () => {
  it('for somebody without limits is only the address and the role', () => {
    expect(shareBody({ ...EMPTY, email: ' cleo@example.com ' }, null, false)).toEqual({ role: 'viewer', to: { email: 'cleo@example.com' }, byMail: false, open: [] });
    expect(shareBody({ ...EMPTY, who: 'user:usrA' }, null, true)).toEqual({ role: 'viewer', to: { userId: 'usrA' }, byMail: false, open: [] });
  });
  it('for a client names the tables that somebody said are open, and no other', () => {
    expect(shareBody(client(), [table('jobs', 'some'), table('bills', 'all')], true)).toEqual({
      role: 'viewer', client: { group: { name: 'Acme' }, limits: [{ tableId: 'jobs', records: filter }] }, to: { email: 'cleo@example.com' }, byMail: true, open: ['bills'],
    });
  });
  it('leaves half of a condition out of the calculation', () => {
    expect(planOf(client({ groupName: ' ', limits: { jobs: { sees: 'some', filter: null }, bills: { sees: 'none', filter: null } } }), 'New')).toEqual({ role: 'viewer', client: { group: { name: 'New' }, limits: [{ tableId: 'bills', records: 'none' }] } });
  });
});
describe('what is missing', () => {
  const tables = [table('jobs', 'some'), table('bills', 'all')];
  it.each<[string, Draft, readonly CoveredTable[] | null, ReturnType<typeof gapOf>]>([
    ['nothing', client(), tables, null],
    ['an address', client({ email: 'cleo' }), tables, 'who'],
    ['somebody from the list', { ...EMPTY, who: '' }, null, 'who'],
    ['a name for the group', client({ groupName: ' ' }), tables, 'group'],
    ['what the server says', client(), null, 'choice'],
    ['a word about a table', client({ limits: { jobs: { sees: 'some', filter } } }), tables, 'choice'],
    ['a condition', client({ limits: { jobs: { sees: 'some', filter: null }, bills: { sees: 'all', filter: null } } }), [table('jobs', 'all'), table('bills', 'all')], 'condition'],
    ['a limit that works, because another rule opens the table', client(), [table('jobs', 'all'), table('bills', 'all')], 'stillOpen'],
    ['a word about an open table whose rule can\'t be changed', client(), [...tables, table('notes', 'all', true)], 'choice'],
    ['nothing for a table that the group is limited in already', client(), [...tables, table('notes', 'some', true)], null],
  ])('%s', (_, draft, seen, gap) => {
    expect(gapOf(draft, seen)).toBe(gap);
    if (gap) expect(shareBody(draft, seen, true)).toBeNull();
  });
  it('a table with a rule of the group can only be said to be open', () => {
    expect([table('a', 'all'), table('a', 'all', true), table('a', 'some', true)].map(choicesOf)).toEqual([['', 'some', 'none', 'all'], ['', 'all'], []]);
  });
});
it('a group that has the interface already keeps its role, and what was said for another one is forgotten', () => {
  const grants = [{ id: 'grt1', principal: { type: 'group', id: 'grpA' }, scope: { level: 'interface', id: 'itf' }, role: 'editor' }] as unknown as SharingAnswer['grants'];
  expect(withGroup(client(), 'grpA', { grants })).toMatchObject({ groupId: 'grpA', role: 'editor', limits: {} });
  expect(withGroup(client(), 'grpB', { grants })).toMatchObject({ groupId: 'grpB', role: 'viewer', limits: {} });
});
