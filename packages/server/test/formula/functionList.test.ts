import { expect, it } from 'vitest';
import { RECORD_FUNCTIONS } from '../../src/formula/functions/record.ts';
import { FUNCTIONS } from '../../src/formula/functions/index.ts';
// Pure data without React or CSS, so a test of the server may read it.
import { FUNCTION_TOPICS } from '../../../web/src/structure/settings/functionList.ts';

/** The name before the first bracket: how the editor reads it too (insertable.ts). */
const nameOf = (usage: string): string => usage.slice(0, usage.indexOf('('));
/** How many arguments the usage shows. "..." means any number more, so it is not one of them. No usage nests brackets, so a plain split is enough. */
const argCount = (usage: string): number => {
  const list = usage.slice(usage.indexOf('(') + 1, usage.lastIndexOf(')'));
  return list === '' ? 0 : list.split(',').filter((part) => part.trim() !== '...').length;
};

const appFunctions = FUNCTION_TOPICS.flatMap(([, functions]) => functions);
const appNames = appFunctions.map(([usage]) => nameOf(usage));

it('shows the same names as the server', () => {
  // Nothing in the code or the READMEs says that a function is left out on purpose: the header of
  // functionList.ts says that every new server function needs a line there. So the two sets must be equal.
  const server = new Set(FUNCTIONS.keys());
  for (const one of RECORD_FUNCTIONS) server.add(one.name);
  expect(appNames.filter((name) => !server.has(name)), 'only in the app').toEqual([]);
  expect([...server].filter((name) => !appNames.includes(name)), 'only on the server').toEqual([]);
});

it('shows no name twice', () => {
  expect(new Set(appNames).size).toBe(appNames.length);
});

it('shows a number of arguments the server accepts', () => {
  for (const [usage] of appFunctions) {
    const one = FUNCTIONS.get(nameOf(usage));
    // RECORD_FUNCTIONS are built into the compiler without declared argument counts, so there is nothing to check.
    if (!one) continue;
    const shown = argCount(usage);
    expect(shown, usage).toBeGreaterThanOrEqual(one.minArgs);
    if (one.maxArgs !== null) expect(shown, usage).toBeLessThanOrEqual(one.maxArgs);
  }
});
