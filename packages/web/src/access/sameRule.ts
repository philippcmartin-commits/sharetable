import type { AccessAnswer, BaseDescription } from '@sharetable/shared';
import { call } from '../api/call.ts';
import type { FieldRuleBody, RecordRuleBody } from './bodies.ts';
import { principalOption } from './principals.ts';

type FieldRule = AccessAnswer['fieldRules'][number];
type RecordRule = AccessAnswer['recordRules'][number];
/** There is one rule for each person, group or role and field. A new one takes the place of the old one, which nobody should learn only later. */
export const fieldRuleLike = (rules: readonly FieldRule[], { principal, fieldId }: Pick<FieldRuleBody, 'principal' | 'fieldId'>): FieldRule | null =>
  rules.find((rule) => rule.fieldId === fieldId && principalOption(rule.principal) === principalOption(principal)) ?? null;
/** The same for a table and which of its records can be seen. */
export const recordRuleLike = (rules: readonly RecordRule[], { principal, tableId }: Pick<RecordRuleBody, 'principal' | 'tableId'>): RecordRule | null =>
  rules.find((rule) => rule.tableId === tableId && principalOption(rule.principal) === principalOption(principal)) ?? null;
/** From the server and not from the screen, because somebody else may just have made one. */
export const currentRules = (baseId: BaseDescription['id']): Promise<AccessAnswer> => call('listBaseAccess', { params: { baseId } });
