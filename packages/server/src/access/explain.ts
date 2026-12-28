import { AppError, phrase, SCOPED_PERMISSIONS, spoken, t } from '@sharetable/shared';
import type { Actor, Decision, Explanation, FieldAccess, FilterGroup, Id, Reason, Scope, ScopedPermission } from '@sharetable/shared';
import { rightsAt } from './decide.ts';
import type { Rights } from './decide.ts';
import { usersInMyGroups } from './gate.ts';
import type { Reader } from './reader.ts';
import { openOnOtherSide, rulesAt, tableAccess } from './table.ts';
import { accountOf, whoIs } from './who.ts';
import type { Who } from './who.ts';

/** Says whether a stored record matches one filter for this person. The data layer knows the records, so it answers. */
export type RecordMatches = (recordId: Id<'record'>, filter: FilterGroup, eyes: { userId: Id<'user'>; usersInMyGroups: ReadonlySet<Id<'user'>> }) => boolean;
type ExplainTarget = Scope | { fieldId: Id<'field'> } | { recordId: Id<'record'> };

const missing = (): AppError => new AppError('notFound', 'Not found');

/** What `asUser` can do with the target and why. Only for people who manage access there; to others the target does not exist. */
export function explain(reader: Reader, admin: Actor, asUser: Id<'user'>, target: ExplainTarget, matches: RecordMatches): Explanation {
  const scope = scopeOf(reader, target);
  const own = rightsAt(reader, whoIs(reader, admin), scope);
  if (!own?.has('access.manage') || reader.store.userStatus(asUser) === null) throw missing();
  const { who, rights, permissions } = grantsOf(reader, asUser, scope);
  if ('level' in target || scope.level !== 'table') return { permissions };
  if ('fieldId' in target) return { permissions, field: explainField(reader, who, rights, scope.id, target.fieldId) };
  return { permissions, record: explainRecord(reader, who, rights, scope.id, target.recordId, matches) };
}

function grantsOf(reader: Reader, asUser: Id<'user'>, scope: Scope): { who: Who; rights: Rights; permissions: Explanation['permissions'] } {
  const who = accountOf(reader, asUser);
  const rights = rightsAt(reader, who, scope);
  if (!rights) throw missing();
  return { who, rights, permissions: Object.fromEntries(SCOPED_PERMISSIONS.map((permission) => [permission, rights.decide(permission)])) as Record<ScopedPermission, Decision> };
}
/** Only what roles and separate permissions say, without fields and records. The caller has checked who asks. */
export function explainGrants(reader: Reader, asUser: Id<'user'>, scope: Scope): Explanation {
  if (reader.store.userStatus(asUser) === null) throw missing();
  return { permissions: grantsOf(reader, asUser, scope).permissions };
}

function scopeOf(reader: Reader, target: ExplainTarget): Scope {
  if ('level' in target) return target;
  if ('recordId' in target) {
    const id = reader.store.tableOfRecord(target.recordId);
    if (!id) throw missing();
    return { level: 'table', id };
  }
  const field = reader.store.field(target.fieldId);
  if (!field || field.inTrash) throw missing();
  return { level: 'table', id: field.tableId };
}

const notLimited = (): Reason => ({ text: t('Manages access here, so field and record rules do not apply'), level: 'default' });
/** `access` as the API calls it. */
const AT_MOST: Record<FieldAccess, string> = {
  hidden: phrase('The rules that apply allow at most "hidden"'), readOnly: phrase('The rules that apply allow at most "readOnly"'), editable: phrase('The rules that apply allow at most "editable"'),
};
const ruleReason = (level: 'field' | 'record', text: string, id: Id<'rule'>): Reason => ({ text, level, grantId: id });

function explainField(reader: Reader, who: Who, rights: Rights, tableId: Id<'table'>, fieldId: Id<'field'>): NonNullable<Explanation['field']> {
  const access = tableAccess(reader, who, { via: 'base' }, tableId).fields.get(fieldId) ?? 'hidden';
  const read = rights.decide('record.read');
  if (!read.allowed) return { access, reasons: read.reasons };
  const rule = rulesAt(reader, who, rights, tableId).fields.get(fieldId);
  const reasons: Reason[] = rule?.ruleIds.map((id) => ruleReason('field', spoken(AT_MOST[rule.access]), id)) ?? [];
  if (rights.noRules) reasons.push(notLimited());
  else if (!rule) reasons.push({ text: t('No rule for this field applies'), level: 'default' });
  const field = reader.store.field(fieldId);
  const open = !field || openOnOtherSide(reader, who, null, field);
  if (!open) reasons.push({ text: t('A rule for the field on the other side of this link allows no changes'), level: 'field' });
  // The role allows less than the rule.
  if (access !== (rule?.access ?? 'editable') && (open || !rights.has('record.update'))) reasons.push(...rights.decide('record.update').reasons);
  return { access, reasons };
}

function explainRecord(reader: Reader, who: Who, rights: Rights, tableId: Id<'table'>, recordId: Id<'record'>, matches: RecordMatches): Decision {
  const read = rights.decide('record.read');
  if (!read.allowed || !who.person?.userId) return { allowed: false, reasons: read.reasons };
  if (rights.noRules) return { allowed: true, reasons: [notLimited()] };
  const sight = rulesAt(reader, who, rights, tableId);
  if (sight.recordRuleIds.length === 0) return { allowed: true, reasons: [{ text: t('No rule about records applies'), level: 'default' }] };
  const every = sight.recordRuleIds;
  if (sight.filters === null) {
    const open = reader.rules(tableId).records.filter((rule) => rule.records === 'all' && every.includes(rule.id));
    return { allowed: true, reasons: open.map((rule) => ruleReason('record', t('This rule opens all records'), rule.id)) };
  }
  const eyes = { userId: who.person.userId, usersInMyGroups: usersInMyGroups(reader, who) };
  const matching = sight.filters.filter((one) => matches(recordId, one.filter, eyes));
  if (matching.length > 0) return { allowed: true, reasons: matching.map((one) => ruleReason('record', t('The record matches this rule'), one.ruleId)) };
  return { allowed: false, reasons: every.map((id) => ruleReason('record', t('The record does not match this rule'), id)) };
}
