import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Scope, WorkspaceAccessAnswer } from '@sharetable/shared';
import { apartBelow, basesBelow, grantLine, isDifferent } from '../../src/access/workspace/baseRows.ts';

const [ada, team, workspace] = [newId('user'), newId('group'), newId('workspace')];
const [plans, closed, quiet, table] = [newId('base'), newId('base'), newId('base'), newId('table')];
const people = { users: [{ id: ada, name: 'Ada Lund' }], groups: [{ id: team, name: 'Studio' }] };
const roles = [['editor', 'Editor'], ['viewer', 'Viewer'], ['none', 'No access']].map(([id = '', name = '']) => ({ id, name, rank: 1, permissions: [], builtIn: true }));
const person = { type: 'user', id: ada } as const;
const group = { type: 'group', id: team } as const;
const role = (principal: typeof person | typeof group, scope: Scope, name: 'editor' | 'viewer' | 'none') => ({ id: newId('grant'), principal, scope, role: name });
const answer: WorkspaceAccessAnswer = {
  roles: [
    role(person, { level: 'workspace', id: workspace }, 'editor'), role(person, { level: 'base', id: plans }, 'viewer'), role(group, { level: 'base', id: plans }, 'editor'),
    role(person, { level: 'base', id: closed }, 'none'), role(group, { level: 'table', id: table }, 'viewer'),
  ],
  permissions: [{ id: newId('grant'), principal: person, scope: { level: 'base', id: plans }, permission: 'export' }], fieldRules: [], recordRules: [],
  bases: [{ id: closed, name: null, rules: null }, { id: quiet, name: 'Quiet', rules: 0 }, { id: plans, name: 'Plans', rules: 2 }],
  parts: [{ id: table, baseId: plans, name: 'Projects' }],
};

describe('what counts below a workspace', () => {
  it('says for each base what is different, and what it replaces', () => {
    const rows = basesBelow(answer, roles, people);
    expect(rows.map(({ name }) => name)).toEqual(['Plans', 'Quiet', null]);
    expect(rows[0]?.own.map(grantLine)).toEqual(['Ada Lund: Export', 'Ada Lund: Viewer instead of Editor', 'Studio (group): Editor', 'Studio (group): Viewer on the table Projects']);
    expect(rows[2]?.own.map(grantLine)).toEqual(['Ada Lund: No access instead of Editor']);
    expect(rows.map(isDifferent)).toEqual([true, false, true]);
  });
  it('says which bases a role on the workspace leaves as they are', () => {
    const apart = (principal: typeof person | typeof group, scope: Scope): string => apartBelow(answer, roles, people, principal, scope);
    expect(apart(person, { level: 'workspace', id: workspace })).toBe('Ada Lund already has another role in some bases, and it counts there instead: A base that you can\'t open (No access) and Plans (Viewer).');
    expect(apart(person, { level: 'base', id: plans })).toBe('');
  });
});
