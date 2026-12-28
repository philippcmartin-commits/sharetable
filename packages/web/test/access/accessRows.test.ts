import { describe, expect, it } from 'vitest';
import { FIELD_ACCESS, newId } from '@sharetable/shared';
import type { AccessAnswer, FieldDescription, PeopleAnswer, RoleGrantEntry, RoleSummary, TableDescription } from '@sharetable/shared';
import { FIELD_ACCESSES, fieldRuleRows, peopleRows, recordRuleRows, recordsText, separateRows } from '../../src/access/accessRows.ts';

const ada = newId('user');
const ben = newId('user');
const designers = newId('group');
const tasks = newId('table');
const clients = newId('table');
const secret = newId('field');
const title = newId('field');
const name = newId('field');
const goneField = newId('field');
const unknownTable = newId('table');
const baseId = newId('base');
const workspace = newId('workspace');
const roleCustom = newId('role');

const field = (id: string, tableId: string, fieldName: string): FieldDescription => ({
  id: id as FieldDescription['id'], tableId: tableId as FieldDescription['tableId'], name: fieldName, description: '',
  type: 'text', options: {}, access: 'editable', revision: 'r1',
});
const table = (id: string, tableName: string, fields: FieldDescription[]): TableDescription => ({
  id: id as TableDescription['id'], name: tableName, description: '', permissions: [], primaryFieldId: null, fields, views: [],
});
const base = {
  name: 'Sales',
  tables: [
    table(tasks, 'Tasks', [field(title, tasks, 'Title'), field(secret, tasks, 'Secret')]),
    table(clients, 'Clients', [field(name, clients, 'Name')]),
  ],
};
const people: PeopleAnswer = {
  users: [{ id: ada, name: 'Ada' }, { id: ben, name: 'Ben' }],
  groups: [{ id: designers, name: 'Designers' }],
};
const roles: RoleSummary[] = [
  { id: 'viewer', name: 'Viewer', rank: 20, permissions: ['record.read'], builtIn: true },
  { id: 'editor', name: 'Editor', rank: 60, permissions: ['record.read'], builtIn: true },
  { id: 'owner', name: 'Owner', rank: 100, permissions: ['record.read'], builtIn: true },
  { id: roleCustom, name: 'Reviewer', rank: 30, permissions: ['record.read'], builtIn: false },
];
const emptyAccess: AccessAnswer = { roles: [], permissions: [], fieldRules: [], recordRules: [] };

describe('roles of people', () => {
  it('lists workspace, base and table roles with names and places, and leaves interface roles out', () => {
    const graW = newId('grant');
    const graOther = newId('grant');
    const graBase = newId('grant');
    const graClients = newId('grant');
    const graTasks = newId('grant');
    const graInterface = newId('grant');
    const workspaceRoles: RoleGrantEntry[] = [
      { id: graW, principal: { type: 'user', id: ada }, scope: { level: 'workspace', id: workspace }, role: 'owner' },
      { id: graOther, principal: { type: 'user', id: ben }, scope: { level: 'base', id: baseId }, role: 'viewer' },
    ];
    const access: AccessAnswer = {
      ...emptyAccess,
      roles: [
        { id: graTasks, principal: { type: 'group', id: designers }, scope: { level: 'table', id: tasks }, role: 'editor' },
        { id: graBase, principal: { type: 'user', id: ada }, scope: { level: 'base', id: baseId }, role: 'viewer' },
        { id: graInterface, principal: { type: 'user', id: ben }, scope: { level: 'interface', id: newId('interface') }, role: 'viewer' },
        { id: graClients, principal: { type: 'user', id: ada }, scope: { level: 'table', id: clients }, role: 'editor' },
      ],
    };
    const rows = peopleRows(workspaceRoles, access, roles, people, base);
    expect(rows.map((row) => row.key)).toEqual([graW, graBase, graClients, graTasks]);
    expect(rows.map((row) => row.who)).toEqual(['Ada', 'Ada', 'Ada', 'Designers (group)']);
    expect(rows.map((row) => row.where)).toEqual(['Workspace', 'Sales', 'Clients', 'Tasks']);
    expect(rows.map((row) => row.roleText)).toEqual(['Owner', 'Viewer', 'Editor', 'Editor']);
    expect(rows.map((row) => row.fromWorkspace)).toEqual([true, false, false, false]);
    expect(rows.some((row) => row.key === graInterface || row.key === graOther)).toBe(false);
  });
});

describe('separate rights', () => {
  it('lists base and table grants, with the permission name and the place, sorted by who then place', () => {
    const graBase = newId('grant');
    const graTable = newId('grant');
    const graGroup = newId('grant');
    const graInterface = newId('grant');
    const permissions: AccessAnswer['permissions'] = [
      { id: graTable, principal: { type: 'user', id: ada }, scope: { level: 'table', id: tasks }, permission: 'token.create' },
      { id: graInterface, principal: { type: 'user', id: ben }, scope: { level: 'interface', id: newId('interface') }, permission: 'form.publishLink' },
      { id: graGroup, principal: { type: 'group', id: designers }, scope: { level: 'base', id: baseId }, permission: 'form.publishLink' },
      { id: graBase, principal: { type: 'user', id: ada }, scope: { level: 'base', id: baseId }, permission: 'export' },
    ];
    const rows = separateRows(permissions, roles, people, base);
    expect(rows.map((row) => row.key)).toEqual([graBase, graTable, graGroup]);
    expect(rows.map((row) => row.who)).toEqual(['Ada', 'Ada', 'Designers (group)']);
    expect(rows.map((row) => row.permissionLabel)).toEqual(['Export', 'API tokens', 'Publish forms']);
    expect(rows.map((row) => row.where)).toEqual(['Sales', 'Tasks', 'Sales']);
  });
  it('has rights from the workspace too, marked as such', () => {
    const permissions: AccessAnswer['permissions'] = [{ id: newId('grant'), principal: { type: 'user', id: ben }, scope: { level: 'workspace', id: workspace }, permission: 'export' }];
    expect(separateRows(permissions, roles, people, base)).toMatchObject([{ who: 'Ben', permissionLabel: 'Export', fromWorkspace: true }]);
  });
});

describe('field rules', () => {
  it('offers exactly the field access choices of the shared schema', () => {
    expect(FIELD_ACCESSES).toEqual([...FIELD_ACCESS]);
  });

  it('names table and field, sorts by table order then field then who, and handles a field that is gone', () => {
    const rulName = newId('rule');
    const rulSecret = newId('rule');
    const rulTitle = newId('rule');
    const rulGone = newId('rule');
    const rules: AccessAnswer['fieldRules'] = [
      { id: rulName, principal: { type: 'role', id: 'viewer' }, fieldId: name as AccessAnswer['fieldRules'][number]['fieldId'], access: 'readOnly' },
      { id: rulGone, principal: { type: 'group', id: designers }, fieldId: goneField as AccessAnswer['fieldRules'][number]['fieldId'], access: 'hidden' },
      { id: rulTitle, principal: { type: 'user', id: ada }, fieldId: title as AccessAnswer['fieldRules'][number]['fieldId'], access: 'editable' },
      { id: rulSecret, principal: { type: 'everyone' }, fieldId: secret as AccessAnswer['fieldRules'][number]['fieldId'], access: 'hidden' },
    ];
    const rows = fieldRuleRows(rules, roles, people, base);
    expect(rows.map((row) => row.key)).toEqual([rulSecret, rulTitle, rulName, rulGone]);
    expect(rows.map((row) => row.tableName)).toEqual(['Tasks', 'Tasks', 'Clients', 'Unknown table']);
    expect(rows.map((row) => row.fieldName)).toEqual(['Secret', 'Title', 'Name', 'Unknown field']);
    expect(rows.map((row) => row.who)).toEqual(['Everyone', 'Ada', 'Viewer (role)', 'Designers (group)']);
    expect(rows.map((row) => row.accessLabel)).toEqual(['Hidden', 'Editable', 'Read only', 'Hidden']);
  });
});

describe('record rules', () => {
  it('says what kind of records a rule allows, including a filter that cannot be read', () => {
    expect(recordsText('all')).toBe('All records');
    expect(recordsText('none')).toBe('No records');
    expect(recordsText(null)).toBe('No records (the filter cannot be read)');
    expect(recordsText({ match: 'all', items: [] })).toBe('Only records that match a filter');
  });

  it('lists rules by table order and then who, with a fallback for a table that is gone', () => {
    const rulAll = newId('rule');
    const rulNone = newId('rule');
    const rulFilter = newId('rule');
    const rulGone = newId('rule');
    const rulUnknown = newId('rule');
    const rules: AccessAnswer['recordRules'] = [
      { id: rulAll, principal: { type: 'user', id: ada }, tableId: tasks, records: 'all' },
      { id: rulNone, principal: { type: 'everyone' }, tableId: clients, records: 'none' },
      { id: rulFilter, principal: { type: 'role', id: 'viewer' }, tableId: tasks, records: { match: 'all', items: [] } },
      { id: rulGone, principal: { type: 'group', id: designers }, tableId: tasks, records: null },
      { id: rulUnknown, principal: { type: 'user', id: ben }, tableId: unknownTable, records: 'all' },
    ];
    const rows = recordRuleRows(rules, roles, people, base);
    expect(rows.map((row) => row.key)).toEqual([rulAll, rulGone, rulFilter, rulNone, rulUnknown]);
    expect(rows.map((row) => row.tableName)).toEqual(['Tasks', 'Tasks', 'Tasks', 'Clients', 'Unknown table']);
    expect(rows.map((row) => row.who)).toEqual(['Ada', 'Designers (group)', 'Viewer (role)', 'Everyone', 'Ben']);
    expect(rows.map((row) => row.recordsLabel)).toEqual([
      'All records', 'No records (the filter cannot be read)', 'Only records that match a filter', 'No records', 'All records',
    ]);
  });
});
