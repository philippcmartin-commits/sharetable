import { newId } from '@sharetable/shared';
import type { ChosenTable, Id, TokenRight } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { createToken, listTokens, resolveToken, updateToken } from '../../src/accounts/index.ts';
import { DAY, add, addBase, auditOf, codeOf, withAdmin } from './world.ts';

const NOW = '2026-12-25T10:00:00.000Z';
/** Ben may read and make tokens in two bases. `rooms` and `staff` are in the first one. */
async function setUp() {
  const w = await withAdmin();
  const ben = await add(w, 'Ben');
  const [app, other] = [addBase(w, 'Office'), addBase(w, 'Studio')];
  const table = (baseId: Id<'base'>, name: string): Id<'table'> => {
    const id = newId('table');
    w.db.prepare("INSERT INTO tables (id, base_id, name, position, created_at) VALUES (?, ?, ?, 1, 't')").run(id, baseId, name);
    w.allow(ben.id, 'record.read', id);
    return id;
  };
  for (const base of [app, other]) for (const permission of ['record.read', 'token.create'] as const) w.allow(ben.id, permission, base);
  const [rooms, staff, films] = [table(app, 'Rooms'), table(app, 'Staff'), table(other, 'Films')];
  const make = (body: object) => createToken(w.accounts, ben.caller, { name: 'Report', canWrite: false, ...body });
  const change = (id: Id<'token'>, body: object, confirmed = false) => { updateToken(w.accounts, ben.caller, id, body, confirmed); };
  const stored = (id: Id<'token'>) => { const { baseIds, tables, canWrite, canWriteScripts, expiresAt, name } = w.accounts.data.tokens.byId(id)!; return { baseIds, tables: tables.map(({ tableId, rights }) => [tableId, ...rights]), canWrite, canWriteScripts, expiresAt, name }; };
  return { w, ben, app, other, rooms, staff, films, make, change, stored };
}
const chosen = (tableId: Id<'table'>, ...rights: TokenRight[]): ChosenTable => ({ tableId, rights });

describe('a token for chosen tables', () => {
  it('is stored with its rights in one order, gives them to the actor, and is listed with names', async () => {
    const { w, ben, app, other, rooms, films, make } = await setUp();
    const { id, secret } = make({ baseIds: [other], tables: [chosen(rooms, 'change', 'read')], canWrite: true });
    expect(resolveToken(w.accounts, secret)).toEqual({ kind: 'token', userId: ben.id, tokenId: id, baseIds: [other], canWrite: true, tables: [chosen(rooms, 'read', 'change')] });
    expect(listTokens(w.accounts, ben.own)[0]?.tables).toEqual([{ tableId: rooms, baseId: app, tableName: 'Rooms', baseName: 'Office', rights: ['read', 'change'] }]);
    w.forbid(ben.id, 'record.read', rooms);
    expect(listTokens(w.accounts, ben.own)[0]?.tables).toMatchObject([{ tableName: null, baseName: 'Office' }]);
    w.forbid(ben.id, 'record.read', app);
    expect(listTokens(w.accounts, ben.own)[0]?.tables).toMatchObject([{ tableName: null, baseName: null, rights: ['read', 'change'] }]);
    expect(auditOf(w, 'createToken')[0]?.details).toMatchObject({ tables: [{ tableId: rooms }], result: 'done' });
    expect(JSON.stringify(auditOf(w, 'createToken'))).not.toContain('Rooms');
    expect(films).not.toBe(rooms);
  });
  it('is refused for what the person can\'t read, and a closed table looks like a missing one', async () => {
    const { w, ben, app, rooms, staff, make } = await setUp();
    w.forbid(ben.id, 'record.read', staff);
    const code = (body: object) => codeOf(() => make(body));
    expect([await code({ tables: [chosen(staff, 'read')] }), await code({ tables: [chosen(newId('table'), 'read')] })]).toEqual(['notFound', 'notFound']);
    expect([await code({}), await code({ baseIds: [app], tables: [chosen(rooms, 'read')] })]).toEqual(['invalidValue', 'invalidValue']);
    w.forbid(ben.id, 'token.create', app);
    expect(await code({ tables: [chosen(rooms, 'read')] })).toBe('notAllowed');
    w.db.prepare("UPDATE tables SET deleted_at = 't'").run();
    expect(await code({ tables: [chosen(rooms, 'read')] })).toBe('notFound');
    expect(listTokens(w.accounts, ben.own)).toEqual([]);
  });
  it('writes no scripts, and the switch for whole bases stays off without one', async () => {
    const { w, ben, other, rooms, make, stored } = await setUp();
    expect(stored(make({ tables: [chosen(rooms, 'read')], canWrite: true }).id)).toMatchObject({ canWrite: false, canWriteScripts: false });
    expect(await codeOf(() => make({ tables: [chosen(rooms, 'read')], canWrite: true, canWriteScripts: true }))).toBe('invalidValue');
    expect(await codeOf(() => make({ baseIds: [other], tables: [chosen(rooms, 'read')], canWrite: true, canWriteScripts: true }))).toBe('notAllowed');
    w.allow(ben.id, 'script.edit', other);
    expect(stored(make({ baseIds: [other], tables: [chosen(rooms, 'read')], canWrite: true, canWriteScripts: true }).id)).toMatchObject({ canWriteScripts: true });
  });
});

describe('changing a token', () => {
  it('to less works at once: fewer tables, fewer rights, single tables in place of all, an earlier end, no writing', async () => {
    const { rooms, staff, films, app, other, make, change, stored } = await setUp();
    const { id } = make({ tables: [chosen(rooms, 'read', 'change', 'comments'), chosen(staff, 'read')], expiresAt: '2027-03-01T00:00:00.000Z' });
    change(id, { tables: [chosen(rooms, 'read', 'change')] });
    change(id, { expiresAt: '2027-01-01T00:00:00Z', name: ' Weekly ' });
    expect(stored(id)).toEqual({ baseIds: [], tables: [[rooms, 'read', 'change']], canWrite: false, canWriteScripts: false, expiresAt: '2027-01-01T00:00:00.000Z', name: 'Weekly' });
    const whole = make({ baseIds: [app, other], canWrite: true }).id;
    change(whole, { baseIds: [other], tables: [chosen(rooms, 'read', 'create', 'change', 'delete', 'comments', 'files', 'structure')] });
    change(whole, { canWrite: false });
    change(whole, { baseIds: [], tables: [chosen(films, 'read', 'files')] });
    expect(stored(whole)).toMatchObject({ baseIds: [], tables: [[films, 'read', 'files']], canWrite: false });
  });
  it('to more needs the password again, and then the same checks as a new one', async () => {
    const { w, ben, rooms, staff, app, other, make, change, stored } = await setUp();
    const { id } = make({ baseIds: [other], tables: [chosen(rooms, 'read')], expiresAt: '2027-01-01T00:00:00Z' });
    w.allow(ben.id, 'script.edit', other);
    const more: object[] = [
      { tables: [chosen(rooms, 'read', 'change')] }, { tables: [chosen(rooms, 'create')] }, { tables: [chosen(rooms, 'read'), chosen(staff, 'read')] }, { baseIds: [other, app], tables: [] },
      { canWrite: true }, { canWrite: true, canWriteScripts: true }, { expiresAt: null }, { expiresAt: '2027-01-01T00:00:01Z' },
      // Writes nothing in the whole base, so this is more, although reading there is not.
      { baseIds: [], tables: [chosen(rooms, 'read'), chosen(tableIn(w, other), 'read', 'change')] },
    ];
    const before = stored(id);
    for (const body of more) expect([body, await codeOf(() => { change(id, body); })]).toEqual([body, 'passwordNeeded']);
    expect(stored(id)).toEqual(before);
    w.forbid(ben.id, 'record.read', staff);
    expect(await codeOf(() => { change(id, { tables: [chosen(rooms, 'read'), chosen(staff, 'read')] }, true); })).toBe('notFound');
    w.forbid(ben.id, 'token.create', app);
    expect(await codeOf(() => { change(id, { tables: [chosen(rooms, 'read', 'change')] }, true); })).toBe('notAllowed');
    w.allow(ben.id, 'token.create', app);
    for (const body of more.slice(0, 2)) change(id, body, true);
    expect(stored(id).tables).toEqual([[rooms, 'create']]);
    change(id, { canWrite: true, canWriteScripts: true, expiresAt: null }, true);
    expect(stored(id)).toMatchObject({ canWriteScripts: true, expiresAt: null });
    change(id, { canWrite: false });
    expect(stored(id)).toMatchObject({ canWrite: false, canWriteScripts: false });
  });
  it('to less also works for somebody who has lost rights since', async () => {
    const { w, ben, app, rooms, staff, make, change, stored } = await setUp();
    const { id } = make({ tables: [chosen(rooms, 'read', 'change'), chosen(staff, 'read')] });
    for (const [permission, scope] of [['token.create', app], ['record.read', rooms], ['record.read', app]] as const) w.forbid(ben.id, permission, scope);
    change(id, { tables: [chosen(rooms, 'read')] });
    expect(stored(id).tables).toEqual([[rooms, 'read']]);
  });
  it('is only for its owner, and writes who changed what into the audit log', async () => {
    const { w, ben, app, rooms, make, change } = await setUp();
    const { id } = make({ tables: [chosen(rooms, 'read', 'change')] });
    expect(await codeOf(() => { updateToken(w.accounts, w.admin.caller, id, { name: 'Mine' }, true); })).toBe('notFound');
    const viewing = { actor: { ...ben.actor, viewingAs: { userId: w.admin.id, baseId: app } }, address: null };
    expect(await codeOf(() => { updateToken(w.accounts, viewing, id, { name: 'Mine' }, true); })).toBe('notAllowed');
    const token = { actor: { kind: 'token' as const, userId: ben.id, tokenId: id, baseIds: [app], canWrite: true }, address: null };
    expect(await codeOf(() => { updateToken(w.accounts, token, id, { name: 'Mine' }, true); })).toBe('notAllowed');
    change(id, { tables: [chosen(rooms, 'read')] });
    expect(auditOf(w, 'updateToken')[0]).toMatchObject({ userId: ben.id, targetId: id, details: { result: 'done', tables: [{ tableId: rooms, rights: ['read'] }] } });
  });
  it('refuses an end in the past, but not another change after the end', async () => {
    const { w, rooms, make, change, stored } = await setUp();
    const { id } = make({ tables: [chosen(rooms, 'read', 'change')], expiresAt: '2026-12-26T10:00:00Z' });
    expect(await codeOf(() => { change(id, { expiresAt: NOW }); })).toBe('invalidValue');
    w.wait(2 * DAY);
    change(id, { tables: [chosen(rooms, 'read')] });
    expect(stored(id).tables).toEqual([[rooms, 'read']]);
    expect(await codeOf(() => { change(id, { expiresAt: '2026-12-30T00:00:00Z' }); })).toBe('passwordNeeded');
  });
  it('leaves out what is in the trash, so a list that is saved then loses it', async () => {
    const { w, rooms, staff, make, change, stored } = await setUp();
    const { id } = make({ tables: [chosen(rooms, 'read', 'change'), chosen(staff, 'read')] });
    w.db.prepare("UPDATE tables SET deleted_at = 't' WHERE id = ?").run(staff);
    expect(stored(id).tables).toEqual([[rooms, 'read', 'change']]);
    w.db.prepare('UPDATE tables SET deleted_at = NULL').run();
    expect(stored(id).tables).toHaveLength(2);
    w.db.prepare("UPDATE tables SET deleted_at = 't' WHERE id = ?").run(staff);
    change(id, { tables: [chosen(rooms, 'read')] });
    w.db.prepare('UPDATE tables SET deleted_at = NULL').run();
    expect(stored(id).tables).toEqual([[rooms, 'read']]);
  });
});
function tableIn(w: Awaited<ReturnType<typeof withAdmin>>, baseId: Id<'base'>): Id<'table'> {
  const id = newId('table');
  w.db.prepare("INSERT INTO tables (id, base_id, name, position, created_at) VALUES (?, ?, 'More', 2, 't')").run(id, baseId);
  return id;
}
