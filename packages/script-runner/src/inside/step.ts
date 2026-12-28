import { send } from './calls.ts';
import type { Begin } from './host.ts';
import { most } from './host.ts';
import { asData } from './json.ts';
import { missing } from './missing.ts';
import { known, similar } from './names.ts';
import { world } from './world/world.ts';

/** What belongs to the step of the automation: its inputs, secrets and outputs. */
export function makeInput(begin: Begin): Record<string, unknown> {
  const inputs = JSON.stringify(begin.inputs);
  const secrets = new Map(Object.entries(begin.secrets));
  return {
    // New objects each time: what the script does with one changes nothing in the next.
    config(): unknown { return world.parse(inputs); },
    secret(name: unknown): string {
      const secret = secrets.get(String(name));
      if (secret === undefined) throw new Error(`This step has no secret "${known(name)}". Add it to the step first.${similar(String(name), [...secrets.keys()])}`);
      return secret;
    },
    ...missing('input'),
  };
}

export function makeOutput(): Record<string, unknown> {
  const sizes = new Map<string, number>();
  return {
    set(key: unknown, value: unknown): void {
      if (typeof key !== 'string' || key === '') throw new TypeError('output.set needs a name and a value');
      const what = `output.set("${known(key)}")`;
      const data = asData(value, what);
      if (data === undefined) throw new TypeError(`${what}: undefined can't be sent or saved. Use null for "nothing".`);
      const size = key.length + JSON.stringify(data).length;
      const total = [...sizes.values()].reduce((sum, one) => sum + one, 0) - (sizes.get(key) ?? 0) + size;
      if (total > most.output) throw new RangeError(`${what}: all outputs of a script together can have ${most.output} characters, these are ${total}`);
      sizes.set(key, size);
      send({ type: 'output', key, value: data });
    },
    ...missing('output'),
  };
}
