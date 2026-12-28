import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import {
  checkTarget, fieldRuleBody, grantTarget, recordRuleBody, roleGrantBody, separateGrantBody,
} from '../../src/access/bodies.ts';

const baseId = newId('base');
const base = { id: baseId, workspaceId: newId('workspace') };
const tableId = newId('table');
const fieldId = newId('field');
const recordId = newId('record');
const userId = newId('user');
const groupId = newId('group');

describe('field and record rule bodies', () => {
  it('builds a field rule from a form with a user, group, role or everyone', () => {
    expect(fieldRuleBody({ principal: `user:${userId}`, fieldId, access: 'hidden' })).toEqual({
      principal: { type: 'user', id: userId }, fieldId, access: 'hidden',
    });
    expect(fieldRuleBody({ principal: `group:${groupId}`, fieldId, access: 'readOnly' })).toEqual({
      principal: { type: 'group', id: groupId }, fieldId, access: 'readOnly',
    });
    expect(fieldRuleBody({ principal: 'role:viewer', fieldId, access: 'editable' })).toEqual({
      principal: { type: 'role', id: 'viewer' }, fieldId, access: 'editable',
    });
    expect(fieldRuleBody({ principal: 'everyone', fieldId, access: 'hidden' })).toEqual({
      principal: { type: 'everyone' }, fieldId, access: 'hidden',
    });
  });

  it('leaves a field rule out while the principal or field is missing', () => {
    expect(fieldRuleBody({ principal: '', fieldId, access: 'hidden' })).toBeNull();
    expect(fieldRuleBody({ principal: 'nobody:1', fieldId, access: 'hidden' })).toBeNull();
    expect(fieldRuleBody({ principal: 'everyone', fieldId: '', access: 'hidden' })).toBeNull();
  });

  it('builds a record rule of all, none or a complete filter', () => {
    const filter = { match: 'all' as const, items: [{ fieldId, operator: 'is' as const, value: 'x' }] };
    expect(recordRuleBody({ principal: 'everyone', tableId, records: 'all', filter: null })).toEqual({
      principal: { type: 'everyone' }, tableId, records: 'all',
    });
    expect(recordRuleBody({ principal: `user:${userId}`, tableId, records: 'none', filter })).toEqual({
      principal: { type: 'user', id: userId }, tableId, records: 'none',
    });
    expect(recordRuleBody({ principal: 'role:viewer', tableId, records: 'filter', filter })).toEqual({
      principal: { type: 'role', id: 'viewer' }, tableId, records: filter,
    });
  });

  it('leaves a record rule out while the table or filter is missing', () => {
    const filter = { match: 'all' as const, items: [{ fieldId, operator: 'is' as const, value: 'x' }] };
    expect(recordRuleBody({ principal: 'everyone', tableId: '', records: 'all', filter: null })).toBeNull();
    expect(recordRuleBody({ principal: '', tableId, records: 'none', filter: null })).toBeNull();
    expect(recordRuleBody({ principal: 'everyone', tableId, records: 'filter', filter: null })).toBeNull();
    expect(recordRuleBody({ principal: 'everyone', tableId, records: 'filter', filter: { match: 'all', items: [] } })).toBeNull();
    expect(recordRuleBody({ principal: 'everyone', tableId, records: 'bogus' as 'all', filter })).toBeNull();
  });
});

describe('grant bodies', () => {
  it('builds who and where for a role or a separate permission', () => {
    expect(grantTarget({ principal: `user:${userId}`, scope: 'base' }, baseId)).toEqual({
      principal: { type: 'user', id: userId }, scope: { level: 'base', id: baseId },
    });
    expect(grantTarget({ principal: `group:${groupId}`, scope: `table:${tableId}` }, baseId)).toEqual({
      principal: { type: 'group', id: groupId }, scope: { level: 'table', id: tableId },
    });
    expect(grantTarget({ principal: 'role:viewer', scope: 'base' }, baseId)).toBeNull();
    expect(grantTarget({ principal: 'everyone', scope: 'base' }, baseId)).toBeNull();
    expect(grantTarget({ principal: `user:${userId}`, scope: 'elsewhere' }, baseId)).toBeNull();
  });

  it('adds a role or a separate permission and rejects an empty or unknown one', () => {
    expect(roleGrantBody({ principal: `user:${userId}`, scope: 'base', role: 'viewer' }, baseId)).toEqual({
      principal: { type: 'user', id: userId }, scope: { level: 'base', id: baseId }, role: 'viewer',
    });
    expect(roleGrantBody({ principal: `user:${userId}`, scope: 'base', role: '' }, baseId)).toBeNull();
    expect(roleGrantBody({ principal: 'role:viewer', scope: 'base', role: 'viewer' }, baseId)).toBeNull();
    expect(separateGrantBody({ principal: `group:${groupId}`, scope: `table:${tableId}`, permission: 'export' }, base)).toEqual({
      principal: { type: 'group', id: groupId }, scope: { level: 'table', id: tableId }, permission: 'export',
    });
    expect(separateGrantBody({ principal: `user:${userId}`, scope: 'base', permission: 'bogus' }, base)).toBeNull();
    expect(separateGrantBody({ principal: `user:${userId}`, scope: 'base', permission: '' }, base)).toBeNull();
  });
  it('gives the right to write extensions on the whole workspace, whatever was chosen before', () => {
    expect(separateGrantBody({ principal: `user:${userId}`, scope: `table:${tableId}`, permission: 'extension.edit' }, base)).toEqual({
      principal: { type: 'user', id: userId }, scope: { level: 'workspace', id: base.workspaceId }, permission: 'extension.edit',
    });
    expect(separateGrantBody({ principal: '', scope: 'base', permission: 'extension.edit' }, base)).toBeNull();
  });
});

describe('what explainAccess is asked about', () => {
  it('uses the field, the record, the table or the whole base, in that order', () => {
    expect(checkTarget(baseId, '', '', '')).toEqual({ level: 'base', id: baseId });
    expect(checkTarget(baseId, tableId, '', '')).toEqual({ level: 'table', id: tableId });
    expect(checkTarget(baseId, tableId, fieldId, '')).toEqual({ fieldId });
    expect(checkTarget(baseId, tableId, '', recordId)).toEqual({ recordId });
    expect(checkTarget(baseId, tableId, fieldId, recordId)).toEqual({ fieldId });
    expect(checkTarget(baseId, '', fieldId, '')).toEqual({ fieldId });
  });
});
