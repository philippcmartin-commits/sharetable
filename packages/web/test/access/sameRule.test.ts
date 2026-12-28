import { expect, it } from 'vitest';
import type { AccessAnswer, Id } from '@sharetable/shared';
import { fieldRuleLike, recordRuleLike } from '../../src/access/sameRule.ts';

const ben = { type: 'user', id: 'usrBen' as Id<'user'> } as const;
const everyone = { type: 'everyone' } as const;
const [budget, status] = ['fldBudget', 'fldStatus'] as Id<'field'>[] as [Id<'field'>, Id<'field'>];
const [projects, clients] = ['tblProjects', 'tblClients'] as Id<'table'>[] as [Id<'table'>, Id<'table'>];

it('finds the rule for the same person and field that a new one would replace', () => {
  const rules = [{ id: 'rulA', principal: ben, fieldId: budget, access: 'hidden' }, { id: 'rulB', principal: everyone, fieldId: status, access: 'readOnly' }] as AccessAnswer['fieldRules'];
  expect(fieldRuleLike(rules, { principal: ben, fieldId: budget })).toBe(rules[0]);
  expect(fieldRuleLike(rules, { principal: everyone, fieldId: status })).toBe(rules[1]);
  expect([fieldRuleLike(rules, { principal: everyone, fieldId: budget }), fieldRuleLike(rules, { principal: ben, fieldId: status })]).toEqual([null, null]);
});
it('does the same for records of a table', () => {
  const rules = [{ id: 'rulA', principal: ben, tableId: projects, records: 'none' }] as AccessAnswer['recordRules'];
  expect(recordRuleLike(rules, { principal: ben, tableId: projects })).toBe(rules[0]);
  expect([recordRuleLike(rules, { principal: ben, tableId: clients }), recordRuleLike(rules, { principal: everyone, tableId: projects })]).toEqual([null, null]);
});
