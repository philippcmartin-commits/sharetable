import type { Step } from '@sharetable/shared';
import { StepFailure } from './failures.ts';
import type { Doing, Result } from './steps.ts';
import { evaluate } from './values.ts';

export async function runScript(step: Extract<Step, { type: 'runScript' }>, doing: Doing): Promise<Result<'runScript'>> {
  const inputs = (hide: (value: unknown) => unknown): Record<string, unknown> => {
    const values: Record<string, unknown> = {};
    const shown: Record<string, unknown> = {};
    // Set first: if one can't be worked out, the history shows those before it.
    doing.input = shown;
    for (const [name, expression] of Object.entries(step.inputs)) {
      values[name] = evaluate(expression, doing.scope);
      shown[name] = hide(values[name]);
    }
    return values;
  };
  const { baseId, actor, version, signal, turns } = doing;
  const { outputs, console, error } = await doing.scripts.run({
    step, inputs, baseId, actor, version, signal, turns, begin: () => { doing.begin(); }, onConsole: (text) => { doing.showConsole(text); },
  });
  doing.console = console;
  if (error !== null) throw new StepFailure(error);
  return { output: outputs };
}
