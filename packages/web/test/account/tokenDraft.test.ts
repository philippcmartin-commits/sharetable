import type { Id, TokenView } from '@sharetable/shared';
import { createTokenSchema, updateTokenSchema } from '@sharetable/shared';
import { expect, it } from 'vitest';
import { NEW_TOKEN, bodyOf, draftOf, hasSwitches, lostTables, problemOf, withBase, withTable } from '../../src/account/tokenDraft.ts';
import type { TokenDraft } from '../../src/account/tokenDraft.ts';

const [OFFICE, STUDIO] = ['appAAAAAAAAAAAAAA', 'appBBBBBBBBBBBBBB'] as [Id<'base'>, Id<'base'>];
const [ROOMS, STAFF] = ['tblAAAAAAAAAAAAAA', 'tblBBBBBBBBBBBBBB'] as [Id<'table'>, Id<'table'>];
const NOW = Date.parse('2026-12-26T10:00:00.000Z');
const nameOf = (id: string): string => (id === OFFICE ? 'Office' : 'Studio');
const named: TokenDraft = { ...NEW_TOKEN, name: ' Report ' };
const token = { id: 'tok1', name: 'Report', baseIds: [STUDIO], canWrite: true, canWriteScripts: false, expiresAt: null, tables: [{ tableId: ROOMS, tableName: 'Rooms', baseId: OFFICE, baseName: 'Office', rights: ['read'] }, { tableId: STAFF, tableName: null, baseId: OFFICE, baseName: 'Office', rights: ['create'] }] } as unknown as TokenView;

it('says what is missing, one thing after the other', () => {
  expect(problemOf(NEW_TOKEN, nameOf)).toBe('Type a name for the token.');
  expect(problemOf(named, nameOf)).toBe('Choose at least one base.');
  const empty = withBase(named, OFFICE, new Map());
  expect(problemOf(empty, nameOf)).toBe('Choose at least one table of Office, or take the base out.');
  expect(problemOf(withBase(empty, OFFICE, withTable(new Map(), ROOMS, ['read'])), nameOf)).toBeNull();
  expect(problemOf(withBase(named, OFFICE, 'all'), nameOf)).toBeNull();
});
it('sends whole bases and single tables apart, and the switches only for whole bases', () => {
  const writes = { ...named, canWrite: true, canWriteScripts: true };
  const tables = withBase(writes, OFFICE, withTable(withTable(new Map(), ROOMS, ['read']), STAFF, ['create']));
  const body = bodyOf(tables, NOW);
  expect(body).toEqual({ name: 'Report', baseIds: [], tables: [{ tableId: ROOMS, rights: ['read'] }, { tableId: STAFF, rights: ['create'] }], canWrite: false, canWriteScripts: false, expiresAt: '2027-03-26T10:00:00.000Z' });
  expect(createTokenSchema.safeParse(body).success).toBe(true);
  expect(hasSwitches(tables)).toBe(false);
  const mixed = withBase(tables, STUDIO, 'all');
  expect(hasSwitches(mixed)).toBe(true);
  expect(bodyOf(mixed, NOW)).toMatchObject({ baseIds: [STUDIO], canWrite: true, canWriteScripts: true });
  expect(bodyOf({ ...mixed, expiry: 'never' }, NOW)).not.toHaveProperty('expiresAt');
});
it('takes a table out with its last right, and a base with all of its tables', () => {
  const some = withTable(withTable('all', ROOMS, ['read']), STAFF, ['read']);
  expect([...(some as Map<string, unknown>).keys()]).toEqual([ROOMS, STAFF]);
  expect([...(withTable(some, ROOMS, []) as Map<string, unknown>).keys()]).toEqual([STAFF]);
  expect(withBase(withBase(named, OFFICE, some), OFFICE, null).bases.size).toBe(0);
});
it('begins a change with what the token has, and sends the same when nothing was touched', () => {
  const draft = draftOf(token);
  expect(draft.expiry).toBe('asIs');
  const body = bodyOf(draft, NOW);
  expect(body).toEqual({ name: 'Report', baseIds: [STUDIO], tables: [{ tableId: ROOMS, rights: ['read'] }, { tableId: STAFF, rights: ['create'] }], canWrite: true, canWriteScripts: false });
  expect(updateTokenSchema.safeParse(body).success).toBe(true);
});
it('keeps tables on the screen that the person can\'t open any more', () => {
  expect(lostTables(token, OFFICE, new Set([ROOMS])).map(({ tableId }) => tableId)).toEqual([STAFF]);
  expect(lostTables(token, STUDIO, new Set())).toEqual([]);
  expect(lostTables(null, OFFICE, new Set())).toEqual([]);
});
