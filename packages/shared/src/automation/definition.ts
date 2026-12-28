import { z } from 'zod';
import type { Expression } from './expressions.ts';
import { stepSchema } from './steps.ts';
import type { FieldWrite, FindGroup, Step, StepConditionGroup } from './steps.ts';
import { t } from '../language/speech.ts';
import { leavesOf } from '../model/filterGroups.ts';
import { outputKeys, triggerKeys } from './outputs.ts';
import { triggerSchema } from './triggers.ts';
import type { TriggerType } from './triggers.ts';

interface StructureProblem { stepId: string | null; message: string }

/** Rules that keep automations movable to and from Airtable. The tree itself would allow more. */
export function findStructureProblems(steps: readonly Step[], trigger: TriggerType): StructureProblem[] {
  const problems: StructureProblem[] = [];
  const seen = new Set<string>();
  walk(steps, [], new Map([['trigger', triggerKeys(trigger)]]));
  return problems;

  function walk(level: readonly Step[], loops: readonly string[], before: ReadonlyMap<string, readonly string[]>): void {
    const known = new Map(before);
    level.forEach((step, index) => {
      const problem = (message: string) => problems.push({ stepId: step.id, message });
      if (seen.has(step.id)) problem(t('Two steps have the same ID'));
      seen.add(step.id);
      for (const expression of expressionsIn(step)) {
        for (const use of usesIn(expression)) {
          if (use.kind === 'ref') {
            const keys = known.get(use.id);
            if (!keys) problem(t('Uses a value from a step that does not run before it'));
            else if (use.key !== undefined && !keys.includes(use.key)) problem(t('Uses "{name}", which that step does not return', { name: use.key }));
          }
          if (use.kind === 'item' && !loops.includes(use.id)) problem(t('Uses the current item outside its repeating group'));
        }
      }
      if (step.type === 'conditional' || step.type === 'repeat') {
        if (index < level.length - 1) problem(t('A group must be the last step of its level'));
      }
      if (step.type === 'conditional') {
        step.branches.forEach((branch, i) => {
          if (branch.when === null && i < step.branches.length - 1) problem(t('Only the last branch can be "else"'));
          walk(branch.steps, loops, known);
        });
      } else if (step.type === 'repeat') {
        if (loops.length > 0) problem(t('A repeating group cannot be inside another one'));
        walk(step.steps, [...loops, step.id], known);
      }
      known.set(step.id, outputKeys(step));
    });
  }
}

type Use = { kind: 'ref' | 'item'; id: string; key: string | undefined };
function usesIn(expression: Expression): Use[] {
  switch (expression.k) {
    case 'value': return [];
    case 'ref': return [{ kind: 'ref', id: expression.from, key: expression.path[0] }];
    case 'item': return [{ kind: 'item', id: expression.loop, key: expression.path[0] }];
    case 'text': return expression.parts.flatMap(usesIn);
    case 'call': return expression.args.flatMap(usesIn);
  }
}

/** Expressions of the step itself, not of the steps inside it. */
function expressionsIn(step: Step): Expression[] {
  switch (step.type) {
    case 'createRecord': return written(step.fields);
    case 'updateRecord': return [step.recordId, ...written(step.fields)];
    case 'deleteRecord': return [step.recordId];
    case 'findRecords': return step.by.kind === 'conditions' ? inFind(step.by.filter) : [];
    case 'sortList': return [step.list];
    case 'runScript': return Object.values(step.inputs);
    case 'sendEmail': return [step.to, step.cc, step.replyTo, step.subject, step.text].filter((one) => one !== null);
    case 'notify': return [step.people, step.text, step.recordId].filter((one) => one !== null);
    case 'repeat': return [step.items];
    case 'conditional': return step.branches.flatMap((branch) => (branch.when ? inConditions(branch.when) : []));
  }
}
const hasExpr = (value: unknown): value is { expr: Expression } => typeof value === 'object' && value !== null && 'expr' in value;
const inFind = (group: FindGroup): Expression[] =>
  leavesOf(group).flatMap((item) => (hasExpr(item.value) ? [item.value.expr] : []));
const written = (fields: Record<string, FieldWrite>): Expression[] => Object.values(fields).map((write) => ('add' in write ? write.add : write));
const inConditions = (group: StepConditionGroup): Expression[] =>
  leavesOf(group).flatMap((item) => [item.left, ...(hasExpr(item.value) ? [item.value.expr] : [])]);

export const automationDefinitionSchema = z.strictObject({
  trigger: triggerSchema,
  steps: z.array(stepSchema).max(100),
}).superRefine((definition, ctx) => {
  for (const problem of findStructureProblems(definition.steps, definition.trigger.type)) {
    ctx.addIssue({ code: 'custom', message: problem.message, params: { stepId: problem.stepId } });
  }
});
export type AutomationDefinition = z.infer<typeof automationDefinitionSchema>;
