import type { Step } from '@sharetable/shared';
import { check } from './conditions.ts';
import { StepOver } from './failures.ts';
import type { Doing, Result } from './steps.ts';
import { evaluate, listOf } from './values.ts';

type Conditional = Extract<Step, { type: 'conditional' }>;

/** The first branch that matches. None is fine too. The choice is saved before its steps begin, so a restart can't choose another one. */
export async function decide(step: Conditional, doing: Doing): Promise<Result<'conditional'>> {
  const branches: unknown[] = [];
  doing.input = { branches };
  let branch: number | null = null;
  for (const [index, { name, when }] of step.branches.entries()) {
    const checked = when && check(when, doing.scope, doing.store.nowMs);
    branches.push({ name, when: checked });
    if (checked && !checked.holds) continue;
    branch = index;
    break;
  }
  const output = { branch };
  doing.save(output);
  await decided(step, doing, output);
  return { output, saved: true };
}
export async function decided(step: Conditional, doing: Doing, { branch }: { branch: number | null }): Promise<void> {
  if (branch !== null) await doing.walk(step.branches[branch]?.steps ?? []);
}

export async function repeat(step: Extract<Step, { type: 'repeat' }>, doing: Doing): Promise<Result<'repeat'>> {
  const all = listOf(evaluate(step.items, doing.scope));
  const items = doing.onlyFirst ? all.slice(0, 1) : all;
  doing.input = { items };
  for (const [index, item] of items.entries()) {
    try { await doing.walk(step.steps, { index, value: item }); } catch (error) {
      doing.partly = { processed: index };
      throw error instanceof StepOver ? new StepOver(`Entry ${index + 1} of ${items.length}, ${error.message}`) : error;
    }
  }
  return { output: { processed: items.length } };
}
