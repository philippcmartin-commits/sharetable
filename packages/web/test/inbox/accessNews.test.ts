import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { AccessNews } from '@sharetable/shared';
import { losesText } from '../../src/admin/signOutText.ts';
import { accessText, placeOf, whereOf, withAccessRead } from '../../src/inbox/accessNews.ts';
import { pathOf } from '../../src/state/place.ts';

const [base, table, portal] = [newId('base'), newId('table'), newId('interface')];
const by = { id: newId('user'), name: 'Ada Lund' };
const role = { id: 'viewer', name: 'Viewer', builtIn: true };
it('says who gave what, or only what', () => {
  expect(accessText({ by, role, permission: null })).toBe('Ada Lund gave you the role "Viewer".');
  expect(accessText({ by: null, role: { id: 'rolX', name: 'Guest', builtIn: false }, permission: null })).toBe('You have been given the role "Guest".');
  expect(accessText({ by, role: null, permission: 'export' })).toBe('Ada Lund gave you the right "Export".');
  expect(accessText({ by: null, role: null, permission: 'export' })).toBe('You have been given the right "Export".');
});
it('names the place and leads there', () => {
  const at = (scope: AccessNews['scope'], baseId: AccessNews['baseId'], baseName: string | null = null): [string, string] => [whereOf({ scope, name: 'X', baseName }), pathOf(placeOf({ scope, baseId }))];
  expect(at({ level: 'workspace', id: newId('workspace') }, null)).toEqual(['Workspace: X', '/']);
  expect(at({ level: 'base', id: base }, base)).toEqual(['Base: X', `/${base}`]);
  expect(at({ level: 'table', id: table }, base, 'Plans')).toEqual(['Table: Plans / X', `/${base}/${table}`]);
  expect(at({ level: 'interface', id: portal }, base)).toEqual(['Interface: X', `/i/${base}/${portal}`]);
});
it('marks one or all as read', () => {
  const [a, b] = ['a', 'b'].map((id) => ({ id, unread: true }) as unknown as AccessNews) as [AccessNews, AccessNews];
  expect(withAccessRead([a, b], 'b').map(({ unread }) => unread)).toEqual([true, false]);
  expect(withAccessRead([a, b], null).map(({ unread }) => unread)).toEqual([false, false]);
});
it('a dialog about a role says what happens if somebody loses a right', () => {
  const people = [{ id: 'usrAda', name: 'Ada' }, { id: 'usrBen', name: 'Ben' }];
  expect(losesText(people.slice(1), 'usrAda')).toBe('If Ben loses a right by this, they will be signed out and have to sign in again.');
  expect(losesText(people.slice(0, 1), 'usrAda')).toBe('If you lose a right by this, you stay signed in here and have to sign in again everywhere else.');
});
