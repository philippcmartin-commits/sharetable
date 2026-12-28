import { FIELD_ACCESS, ruleFilterSchema } from '@sharetable/shared';
import type { FieldAccess, FilterGroup, Id } from '@sharetable/shared';
import type { FieldRule, RecordRule, RoleRef, RulePrincipal } from '../data/access/rows.ts';

/** What rules compare themselves with. `roles` are those of the door: on the table, or on the interface of the page. */
interface Eyes { userId: Id<'user'> | null; groupIds: ReadonlySet<Id<'group'>>; roles: readonly RoleRef[] }
export interface TableRules { fields: readonly FieldRule[]; records: readonly RecordRule[] }

/** What field and record rules leave of a table, before the role is looked at. */
export interface Sight {
  /** Fields with a rule that applies. Every other field: editable. */ fields: ReadonlyMap<Id<'field'>, { access: FieldAccess; ruleIds: Id<'rule'>[] }>;
  /** null: all records. Otherwise records that match one of them; none in the list: no records. */ filters: readonly { ruleId: Id<'rule'>; filter: FilterGroup }[] | null;
  /** The record rules that apply. */ recordRuleIds: readonly Id<'rule'>[];
  /** Every rule that applies and does not name everyone: what treats this person differently. */ ownRuleIds: ReadonlySet<Id<'rule'>>;
}

export const EVERYTHING: Sight = { fields: new Map(), filters: null, recordRuleIds: [], ownRuleIds: new Set() };

function applies(principal: RulePrincipal, eyes: Eyes): boolean {
  switch (principal.type) {
    case 'everyone': return true;
    case 'user': return principal.id === eyes.userId;
    case 'group': return eyes.groupIds.has(principal.id);
    case 'role': return eyes.roles.includes(principal.id);
    default: return false;
  }
}
export const openness = (access: FieldAccess): number => FIELD_ACCESS.indexOf(access);
const moreOpen = (a: FieldAccess, b: FieldAccess): FieldAccess => (openness(a) >= openness(b) ? a : b);
export const lessOpen = (a: FieldAccess, b: FieldAccess): FieldAccess => (openness(a) <= openness(b) ? a : b);

/** Checking a filter takes far longer than using it, and one operation can ask about a thousand people. */
const checked = new WeakMap<object, FilterGroup | null>();
/** A filter that can't be read, or an empty one, which would match every record, counts as "none". The same rule always gives the same object. */
export function readFilter(records: unknown): FilterGroup | null {
  if (typeof records !== 'object' || records === null) return null;
  const known = checked.get(records);
  if (known !== undefined) return known;
  const parsed = ruleFilterSchema.safeParse(records);
  const filter = parsed.success ? parsed.data : null;
  checked.set(records, filter);
  return filter;
}

/** Fields: the most open rule that applies. Records: at least one rule that applies must match. No rule: no limit. */
export function sightOf(eyes: Eyes, rules: TableRules): Sight {
  const fields = new Map<Id<'field'>, { access: FieldAccess; ruleIds: Id<'rule'>[] }>();
  const ownRuleIds = new Set<Id<'rule'>>();
  for (const rule of rules.fields) {
    if (!applies(rule.principal, eyes)) continue;
    if (rule.principal.type !== 'everyone') ownRuleIds.add(rule.id);
    const known = fields.get(rule.fieldId);
    fields.set(rule.fieldId, { access: known ? moreOpen(known.access, rule.access) : rule.access, ruleIds: [...(known?.ruleIds ?? []), rule.id] });
  }
  const applying = rules.records.filter((rule) => applies(rule.principal, eyes));
  for (const rule of applying) if (rule.principal.type !== 'everyone') ownRuleIds.add(rule.id);
  const unlimited = applying.length === 0 || applying.some((rule) => rule.records === 'all');
  const filters = applying.flatMap((rule) => {
    const filter = readFilter(rule.records);
    return filter ? [{ ruleId: rule.id, filter }] : [];
  });
  return { fields, filters: unlimited ? null : filters, recordRuleIds: applying.map((rule) => rule.id), ownRuleIds };
}

type Filters = readonly FilterGroup[] | null;
/** Records that are open in both lists, as one list. Rules that are in both stay as they are; every other pair becomes one filter. */
export function openInBoth(a: Filters, b: Filters): Filters {
  if (a === null || b === null) return a ?? b;
  const shared = a.filter((filter) => b.includes(filter));
  const [onlyA, onlyB] = [a, b].map((list) => list.filter((filter) => !shared.includes(filter))) as [FilterGroup[], FilterGroup[]];
  return [...shared, ...onlyA.flatMap((one) => onlyB.map((other): FilterGroup => ({ match: 'all', items: [one, other] })))];
}

export const fieldAccessIn = (sight: Sight, fieldId: Id<'field'>): FieldAccess => sight.fields.get(fieldId)?.access ?? 'editable';
