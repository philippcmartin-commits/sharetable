import { z } from 'zod';
import { idSchema } from './ids.ts';
import type { Id } from './ids.ts';
import { dateOperandSchema, dateRangeSchema } from './dates.ts';
import { MAX_CONDITIONS, MAX_FILTER_DEPTH, areFewConditions, hasEmptySubgroup, leavesOf } from './filterGroups.ts';
import type { Group } from './filterGroups.ts';
import { OPERATORS, isActorOperand, operandProblem } from './operators.ts';
import type { Operator } from './operators.ts';
import { refusal } from '../language/refusal.ts';
import { phrase } from '../language/speech.ts';
import type { Said } from '../language/speech.ts';

/** Stands for the person asking. Only where there is one: views, pages and access rules. */
const actorOperandSchema = z.discriminatedUnion('actor', [
  z.strictObject({ actor: z.literal('currentUser') }),
  z.strictObject({ actor: z.literal('usersInMyGroups') }),
]);
export const operandSchema = z.union([
  z.string().max(10_000), z.number(), z.boolean(), z.array(z.string().max(255)).max(1000),
  dateOperandSchema, dateRangeSchema, actorOperandSchema,
]);
export type Operand = z.infer<typeof operandSchema>;

export function groupOf<Leaf>(leaf: z.ZodType<Leaf>, depth = 1): z.ZodType<Group<Leaf>> {
  return z.strictObject({
    match: z.enum(['all', 'any']),
    items: z.array(depth < MAX_FILTER_DEPTH ? z.union([leaf, groupOf(leaf, depth + 1)]) : leaf).max(100),
  }) as unknown as z.ZodType<Group<Leaf>>;
}
export interface Condition { fieldId: Id<'field'>; operator: Operator; value?: Operand | undefined }
export type FilterGroup = Group<Condition>;
const conditionSchema = z.strictObject({ fieldId: idSchema('field'), operator: z.enum(OPERATORS), value: operandSchema.optional() });

/** Wraps a group with the checks its place needs. An empty subgroup would match everything, so it is refused everywhere. */
export function checked<Leaf extends { operator: Operator; value?: unknown }>(
  schema: z.ZodType<Group<Leaf>>, rules: { actor: boolean; empty: boolean },
): z.ZodType<Group<Leaf>> {
  return schema.superRefine((group, ctx) => {
    const refuse = (problem: Said) => ctx.addIssue({ code: 'custom', ...refusal(problem) });
    if (!rules.empty && group.items.length === 0) refuse(phrase('At least one condition is needed'));
    if (hasEmptySubgroup(group)) refuse(phrase('A group without conditions is not allowed'));
    const leaves = leavesOf(group);
    if (leaves.length > MAX_CONDITIONS) return refuse(phrase('At most {count} conditions', { count: MAX_CONDITIONS }));
    for (const { operator, value } of leaves) {
      if (typeof value === 'object' && value !== null && 'expr' in value) continue;
      const problem = operandProblem(operator, value);
      if (problem) refuse(problem);
      if (!rules.actor && isActorOperand(value)) refuse(phrase('"Current user" has no meaning here'));
    }
  });
}

const group = groupOf<Condition>(conditionSchema);
/** Views and pages. Empty means every record. */
export const filterGroupSchema = checked(group, { actor: true, empty: true });
/** Access rules. */
export const ruleFilterSchema = checked(group, { actor: true, empty: false });
/** Lookups, rollups and counts: stored once for everyone, so there is no current user. */
export const storedFilterSchema = checked(group, { actor: false, empty: true });
/** Triggers and forms: no user, and an empty filter would be a mistake. */
export const strictFilterSchema = checked(group, { actor: false, empty: false });

/** "Show only if" of fields in a list. */
export const areFewShowing = (fields: readonly { showIf?: FilterGroup | undefined }[]): boolean => areFewConditions(fields.flatMap(({ showIf }) => showIf ?? []));
/** Every field a filter reads. The access layer uses this to refuse filters on fields the user can't see. */
export const fieldsInFilter = (filter: FilterGroup): Set<Id<'field'>> => new Set(leavesOf(filter).map((condition) => condition.fieldId));
