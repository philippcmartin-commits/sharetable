import { AppError, fieldsInFilter, leavesOf, newId, operandProblemForField, phrase, ruleFilterSchema } from '@sharetable/shared';
import type { Actor, fieldRuleSchema, FieldShape, FilterGroup, Id, recordRuleSchema, Said } from '@sharetable/shared';
import type { AccessField, RulePrincipal } from '../../data/access/rows.ts';
import { usersBehind } from '../change.ts';
import { rightsAt } from '../decide.ts';
import type { Reader } from '../reader.ts';
import { accountOf } from '../who.ts';
import { inChange, isInside, missing, needManage, needPrincipal } from './check.ts';
import type { ChangeParts, Changed, Check, Saved, Warned } from './check.ts';

/** The table must be in the base, and the actor must manage access on both: they may be limited on this one table. */
function needTable(check: Check, baseId: Id<'base'>, tableId: Id<'table'>): void {
  const table = { level: 'table', id: tableId } as const;
  needManage(check, { level: 'base', id: baseId });
  if (!isInside(check.reader, { level: 'base', id: baseId }, table)) throw missing();
  needManage(check, table);
}
function needRulePrincipal(check: Check, principal: RulePrincipal): void {
  if (principal.type === 'everyone') return;
  if (principal.type === 'role') { if (!check.reader.role(principal.id)) throw missing(); return; }
  needPrincipal(check, principal);
}

/** Lookups are checked like the field they show. null: that field is gone, so no condition makes sense. */
function shapeOf(reader: Reader, field: AccessField, depth = 0): FieldShape | null {
  if (field.type !== 'lookup') return { type: field.type, options: field.options };
  const target = reader.store.field((field.options as { targetFieldId: Id<'field'> }).targetFieldId);
  const shown = target && !target.inTrash && depth < 20 ? shapeOf(reader, target, depth + 1) : null;
  return shown && { type: field.type, options: field.options, target: shown };
}

/** Everything that a record rule needs before it is saved, also one that is only looked at. */
export function needRecordRule(check: Check, baseId: Id<'base'>, { tableId, records }: { tableId: Id<'table'>; records: 'all' | 'none' | FilterGroup }): void {
  needTable(check, baseId, tableId);
  if (typeof records === 'object') needFittingFilter(check.reader, tableId, records);
}
function needFittingFilter(reader: Reader, tableId: Id<'table'>, filter: FilterGroup): void {
  const refuse = (message: Said): never => { throw new AppError('invalidValue', message, { path: ['records'] }); };
  // Without a condition the rule would show every record.
  if (!ruleFilterSchema.safeParse(filter).success) refuse(phrase('The filter is not complete'));
  const fields = new Map(reader.liveFields(tableId).map((field) => [field.id, field]));
  if ([...fieldsInFilter(filter)].some((id) => !fields.has(id))) refuse(phrase('The filter uses a field that is not in this table'));
  for (const { fieldId, operator, value } of leavesOf(filter)) {
    const shape = shapeOf(reader, fields.get(fieldId)!);
    const problem = shape ? operandProblemForField(shape, operator, value) : phrase('The field this lookup shows was deleted');
    if (problem) refuse(problem);
  }
}

/** People the rule names who can open anything in this base. */
function namedPeople({ reader, store }: Check, principal: RulePrincipal, baseId: Id<'base'>): Id<'user'>[] {
  const named = principal.type === 'everyone' ? store.activeUsers()
    : principal.type === 'role' ? store.roleGrantsWith(principal.id).flatMap((grant) => usersBehind(reader, grant.principal))
      : usersBehind(reader, principal);
  const opens = (userId: Id<'user'>): boolean => {
    const who = accountOf(reader, userId);
    const inBase = (who.person?.roleGrants ?? []).map((grant) => grant.scope).filter((scope) => reader.livePlace(scope)?.baseId === baseId);
    return [{ level: 'base', id: baseId } as const, ...inBase].some((scope) => rightsAt(reader, who, scope)?.open === true);
  };
  return [...new Set(named)].filter(opens);
}

function inRuleChange<T>(parts: ChangeParts, actor: Actor, baseId: Id<'base'>, work: (check: Check) => T): T & Warned {
  return inChange(parts, actor, (check) => (parts.aroundRule ? parts.aroundRule(baseId, check.userId, () => work(check)) : { ...work(check), warnings: [] }));
}

/**
 * Rules count at the next request. Signing out everyone in the base for each change of a rule would only be in the way, so nobody is `losing` here.
 * Every rule needs access.manage, and whoever has that is limited by no rule. So nothing can be given here that they lack.
 * `open`: tables that people from outside may see whole afterwards, see `Opening`. A rule can open one by being taken away, and by a second one that shows more.
 */
export function ruleEditing(parts: ChangeParts) {
  return {
    setFieldRule: (actor: Actor, baseId: Id<'base'>, input: ReturnType<typeof fieldRuleSchema.parse>): Saved<'rule'> & Warned => inRuleChange(parts, actor, baseId, (check) => {
      const field = check.store.field(input.fieldId);
      needManage(check, { level: 'base', id: baseId });
      if (!field || field.inTrash) throw missing();
      needTable(check, baseId, field.tableId);
      needRulePrincipal(check, input.principal);
      const id = check.store.saveFieldRule({ id: newId('rule'), ...input });
      return { id, affected: namedPeople(check, input.principal, baseId), losing: [] };
    }),
    setRecordRule: (actor: Actor, baseId: Id<'base'>, input: ReturnType<typeof recordRuleSchema.parse>, open: readonly Id<'table'>[] = []): Saved<'rule'> & Warned => inRuleChange(parts, actor, baseId, (check) => {
      needRecordRule(check, baseId, input);
      needRulePrincipal(check, input.principal);
      const id = parts.opening.watch(baseId, { actor, open }, () => check.store.saveRecordRule({ id: newId('rule'), ...input }));
      return { id, affected: namedPeople(check, input.principal, baseId), losing: [] };
    }),
    removeRule: (actor: Actor, baseId: Id<'base'>, ruleId: Id<'rule'>, open: readonly Id<'table'>[] = []): Changed & Warned => inRuleChange(parts, actor, baseId, (check) => {
      const { store } = check;
      needManage(check, { level: 'base', id: baseId });
      const fieldRule = store.fieldRule(ruleId);
      const rule = fieldRule ?? store.recordRule(ruleId);
      const tableId = fieldRule ? store.field(fieldRule.fieldId)?.tableId : store.recordRule(ruleId)?.tableId;
      if (!rule || !tableId) throw missing();
      needTable(check, baseId, tableId);
      parts.opening.watch(baseId, { actor, open }, () => { store.removeRule(rule.id); });
      return { affected: namedPeople(check, rule.principal, baseId), losing: [] };
    }),
  };
}
