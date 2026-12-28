import { isGroup, locale, t, tCount } from '@sharetable/shared';
import type { DraftStep, Expression, FieldDescription, Id, Operator } from '@sharetable/shared';
import { fieldIn, itemsOf, lookOf } from '../../fields/look.ts';
import { operatorName, valueKind } from '../../filter/conditions.ts';
import { standInFor } from '../conditions/standIn.ts';
import { pillName, pillText } from '../values/pillNames.ts';
import type { Scope } from '../values/scope.ts';
import { branchName } from '../settings/problemWords.ts';
import { cellOf, cellText, isObject } from './cells.ts';
import type { Base, Names } from './cells.ts';
import type { Line } from './lines.ts';

const GROUPS = { all: t('All of these'), any: t('One of these') } as const;
const groupName = (match: unknown): string => GROUPS[match === 'any' ? 'any' : 'all'];

const DAYS: Readonly<Record<string, string>> = {
  today: t('today'), tomorrow: t('tomorrow'), yesterday: t('yesterday'), oneWeekAgo: t('one week ago'), oneWeekFromNow: t('one week from now'), oneMonthAgo: t('one month ago'),
  oneMonthFromNow: t('one month from now'), thisWeek: t('this week'), thisMonth: t('this month'), thisYear: t('this year'), pastWeek: t('the past week'), pastMonth: t('the past month'),
  pastYear: t('the past year'), nextWeek: t('the next week'), nextMonth: t('the next month'), nextYear: t('the next year'),
};
/** "today", "one week ago", "the past 5 days", or the day itself. */
function dayWords(value: Record<string, unknown>): string {
  const mode = String(value['mode']);
  if (mode === 'exactDate') return String(value['date']);
  const days = Number(value['days']);
  switch (mode) {
    case 'daysAgo': return tCount(days, '{count} day ago', '{count} days ago');
    case 'daysFromNow': return tCount(days, '{count} day from now', '{count} days from now');
    case 'pastDays': return tCount(days, 'the past {count} day', 'the past {count} days');
    case 'nextDays': return tCount(days, 'the next {count} day', 'the next {count} days');
    default: return DAYS[mode] ?? mode;
  }
}
/** A value on either side of a condition, as somebody would say it. */
function sideText(value: unknown, field: FieldDescription, base: Base, names: Names): string {
  if (isObject(value) && 'mode' in value) return dayWords(value);
  if (typeof value === 'boolean') return value ? t('yes') : t('no');
  // Not rounded like in the grid: 3.6 is more than 3.5, also where the field shows both as 4.
  if (typeof value === 'number' && field.type === 'number') return new Intl.NumberFormat(locale(), { maximumFractionDigits: 20 }).format(value);
  // The cells of a whole record say more than fits here.
  const entries = (Array.isArray(value) ? value : [value]).map((one: unknown) => (isObject(one) && 'cells' in one ? { id: one['id'], name: names.get(String(one['id'])) ?? t('a record') } : one));
  const cell = cellOf(field, entries, base, names);
  if (cell === undefined) return entries.map((one) => (typeof one === 'string' ? names.get(one) ?? t('something') : t('something'))).join(', ');
  return itemsOf(cell).length === 0 ? t('empty') : cellText(cell, lookOf(field, base));
}
const question = (operator: Operator, right: unknown, field: FieldDescription, base: Base, names: Names): string => {
  const kind = valueKind(field, operator, base);
  return [operatorName(operator, kind), kind === 'none' ? '' : sideText(right, field, base, names)].filter(Boolean).join(' ');
};

/** The conditions with which records were looked for, with their values filled in. null: this is something else. */
export function filterLines(filter: Record<string, unknown>, base: Base, names: Names): Line[] | null {
  if (!Array.isArray(filter['items'])) return null;
  const lines = (filter['items'] as unknown[]).map((item): Line => {
    if (isObject(item) && Array.isArray(item['items'])) return { name: groupName(item['match']), text: null, inside: filterLines(item, base, names) ?? [] };
    const { fieldId, operator, value } = item as { fieldId: Id<'field'>; operator: Operator; value: unknown };
    const field = fieldIn(base, fieldId);
    return { name: field?.name ?? t('A deleted field'), text: field ? question(operator, value, field, base, names) : null, inside: [] };
  });
  return lines.length > 1 && filter['match'] === 'any' ? [{ name: groupName('any'), text: null, inside: lines }] : lines;
}

interface Checked { holds: boolean; items?: Checked[]; match?: string; left?: unknown; operator?: Operator; value?: unknown }
type Conditional = Extract<DraftStep, { type: 'conditional' }>;
type When = NonNullable<Conditional['branches'][number]['when']>;
const answer = (holds: boolean): string => (holds ? t('true|condition') : t('not true'));
/** What was checked in each case until one was true. `input`: what the runner has written down. null: it doesn't fit this step, or was shortened. */
export function casesLines({ branches }: Conditional, input: unknown, scope: Scope, names: Names): Line[] | null {
  if (!isObject(input) || !Array.isArray(input['branches']) || input['branches'].length > branches.length) return null;
  return (input['branches'] as { when: Checked | null }[]).map(({ when }, index): Line => {
    const branch = branches[index];
    const name = branch && (branch.when !== null || branch.name) ? branchName(branch, index) : t('Otherwise');
    return when === null ? { name, text: t('always, if nothing above is true'), inside: [] } : { name, text: answer(when.holds), inside: checkedLines(when, branch?.when ?? null, scope, names) };
  });
}
function checkedLines(group: Checked, asked: When | null, scope: Scope, names: Names): Line[] {
  const lines = (group.items ?? []).map((item, index): Line => {
    const from = asked?.items[index];
    const inner = from && isGroup(from) ? from : null;
    if (item.items) return { name: groupName(item.match), text: answer(item.holds), inside: checkedLines(item, inner as When | null, scope, names) };
    const left = from && !inner ? (from as { left: Expression | null }).left : null;
    const field = standInFor(left, scope);
    const { base } = scope;
    const asks = question(item.operator ?? 'is', item.value, field, base, names);
    return { name: left ? pillText(pillName(left, scope)) : t('A value'), text: t('{question}: {answer}. It was {value}.', { question: asks, answer: answer(item.holds), value: sideText(item.left, field, base, names) }), inside: [] };
  });
  return lines.length > 1 && group.match === 'any' ? [{ name: groupName('any'), text: null, inside: lines }] : lines;
}
