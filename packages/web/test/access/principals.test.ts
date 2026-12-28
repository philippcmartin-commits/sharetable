import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { FieldDescription, PeopleAnswer, RoleSummary, TableDescription } from '@sharetable/shared';
import {
  grantPrincipalFromOption, grantPrincipalOption, grantPrincipalOptions, principalFromOption, principalName, principalOption,
  roleName, roleOptions, rulePrincipalOptions, scopeLabel, scopeOfOption, scopeOptionValue, scopeOptions,
} from '../../src/access/principals.ts';

const ada = newId('user');
const ben = newId('user');
const designers = newId('group');
const zeta = newId('group');
const tasks = newId('table');
const clients = newId('table');
const roleCustom = newId('role');
const workspace = newId('workspace');

const field = (id: string, tableId: string, name: string): FieldDescription => ({
  id: id as FieldDescription['id'], tableId: tableId as FieldDescription['tableId'], name, description: '', type: 'text', options: {}, access: 'editable', revision: 'r1',
});
const table = (id: string, name: string, fields: FieldDescription[] = []): TableDescription => ({
  id: id as TableDescription['id'], name, description: '', permissions: [], primaryFieldId: null, fields, views: [],
});
const base = { name: 'Sales', tables: [table(tasks, 'Tasks', [field(newId('field'), tasks, 'Title')]), table(clients, 'Clients')] };
const people: PeopleAnswer = {
  users: [{ id: ben, name: 'Ben' }, { id: ada, name: 'Ada' }],
  groups: [{ id: zeta, name: 'Zeta' }, { id: designers, name: 'Alpha' }],
};
const roles: RoleSummary[] = [
  { id: 'viewer', name: 'Viewer', rank: 20, permissions: ['record.read'], builtIn: true },
  { id: roleCustom, name: 'Reviewer', rank: 30, permissions: ['record.read'], builtIn: false },
];

describe('names of principals and places', () => {
  it('names everyone, users, groups and roles, with a fallback for one that is gone', () => {
    expect(principalName({ type: 'everyone' }, people, roles)).toBe('Everyone');
    expect(principalName({ type: 'user', id: ada }, people, roles)).toBe('Ada');
    expect(principalName({ type: 'user', id: newId('user') }, people, roles)).toBe('A removed user');
    expect(principalName({ type: 'group', id: designers }, people, roles)).toBe('Alpha (group)');
    expect(principalName({ type: 'group', id: newId('group') }, people, roles)).toBe('A removed group');
    expect(principalName({ type: 'role', id: 'viewer' }, people, roles)).toBe('Viewer (role)');
    expect(principalName({ type: 'role', id: roleCustom }, people, roles)).toBe('Reviewer (role)');
    expect(principalName({ type: 'role', id: newId('role') }, people, roles)).toBe('A removed role');
  });

  it('names a role and where a grant applies', () => {
    expect(roleName(roles, 'viewer')).toBe('Viewer');
    expect(roleName(roles, roleCustom)).toBe('Reviewer');
    expect(roleName(roles, 'gone')).toBe('A removed role');
    expect(scopeLabel({ level: 'workspace', id: workspace }, base)).toBe('Workspace');
    expect(scopeLabel({ level: 'base', id: newId('base') }, base)).toBe('Sales');
    expect(scopeLabel({ level: 'table', id: tasks }, base)).toBe('Tasks');
    expect(scopeLabel({ level: 'table', id: newId('table') }, base)).toBe('Unknown table');
    expect(scopeLabel({ level: 'interface', id: newId('interface') }, base)).toBe('Interface');
  });
});

describe('options and their values', () => {
  it('turns a principal into an option value and back', () => {
    const principals = [
      { type: 'everyone' } as const,
      { type: 'user', id: ada } as const,
      { type: 'group', id: designers } as const,
      { type: 'role', id: 'viewer' } as const,
    ];
    expect(principals.map(principalOption)).toEqual(['everyone', `user:${ada}`, `group:${designers}`, 'role:viewer']);
    expect(principals.map((one) => principalFromOption(principalOption(one)))).toEqual(principals);
    expect(principalFromOption('')).toBeNull();
    expect(principalFromOption('user:')).toBeNull();
    expect(principalFromOption('nobody:1')).toBeNull();
    expect(principalFromOption('everyone:1')).toBeNull();
  });

  it('keeps only users and groups for grants', () => {
    expect(grantPrincipalFromOption(`user:${ada}`)).toEqual({ type: 'user', id: ada });
    expect(grantPrincipalFromOption(`group:${designers}`)).toEqual({ type: 'group', id: designers });
    expect(grantPrincipalFromOption('role:viewer')).toBeNull();
    expect(grantPrincipalFromOption('everyone')).toBeNull();
    expect(grantPrincipalOption({ type: 'group', id: designers })).toBe(`group:${designers}`);
  });

  it('orders users and groups by name and puts roles and everyone first for rules', () => {
    expect(rulePrincipalOptions(people, roles)).toEqual([
      ['everyone', 'Everyone'],
      ['role:viewer', 'Role: Viewer'],
      [`role:${roleCustom}`, 'Role: Reviewer'],
      [`user:${ada}`, 'Ada'],
      [`user:${ben}`, 'Ben'],
      [`group:${designers}`, 'Alpha (group)'],
      [`group:${zeta}`, 'Zeta (group)'],
    ]);
    expect(grantPrincipalOptions(people)).toEqual([
      [`user:${ada}`, 'Ada'],
      [`user:${ben}`, 'Ben'],
      [`group:${designers}`, 'Alpha (group)'],
      [`group:${zeta}`, 'Zeta (group)'],
    ]);
    expect(roleOptions(roles)).toEqual([['viewer', 'Viewer'], [roleCustom, 'Reviewer']]);
  });

  it('offers the whole base and each table, and reads the choice back', () => {
    const baseId = newId('base');
    expect(scopeOptions(base)).toEqual([['base', 'The whole base'], [`table:${tasks}`, 'Table: Tasks'], [`table:${clients}`, 'Table: Clients']]);
    expect(scopeOfOption('base', baseId)).toEqual({ level: 'base', id: baseId });
    expect(scopeOfOption(`table:${tasks}`, baseId)).toEqual({ level: 'table', id: tasks });
    expect(scopeOfOption('table:', baseId)).toBeNull();
    expect(scopeOfOption('elsewhere', baseId)).toBeNull();
    expect(scopeOfOption('nowhere:1', baseId)).toBeNull();
    expect(scopeOptionValue({ level: 'base', id: baseId })).toBe('base');
    expect(scopeOptionValue({ level: 'table', id: tasks })).toBe(`table:${tasks}`);
  });
});
