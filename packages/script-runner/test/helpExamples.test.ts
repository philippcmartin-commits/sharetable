import { afterEach, expect, it } from 'vitest';
import { ABSENT } from '../../web/src/automations/script/code/absent.ts';
import type { World } from '../../web/src/automations/script/code/world.ts';
import { exampleOf, namedFor } from '../../web/src/automations/script/help/examples.ts';
import { MISSING } from '../src/inside/missing.ts';
import { SCRIPT_REFERENCE } from '../src/reference.ts';
import { TASKS, id, record } from './support/data.ts';
import { endRunners, runScript } from './support/server.ts';
import type { Answers } from './support/server.ts';

afterEach(endRunners);
const world = { tables: [TASKS], inputs: ['taskId'], secrets: ['MAIL_KEY'], outputs: [{ name: 'total', type: 'number' }] } as unknown as World;
const records = [record('One'), record('Two')];
let made = 0;
const answers: Answers = {
  selectRecords: () => records, createRecords: ({ records: all }) => all.map(() => id('rec', `New${++made}`)),
  fetch: ({ url }) => ({ status: 200, statusText: 'OK', url, redirected: false, headers: [], bodyBase64: Buffer.from('{"page":2}').toString('base64') }),
};
/** Each in a function of its own, so that their names don't meet. What fails says which one it was. */
const examples = SCRIPT_REFERENCE.flatMap(({ name, members }) => members.flatMap((member) => {
  const code = exampleOf(name, member.name, namedFor(world));
  return code === null ? [] : [{ name: `${name ?? 'everywhere'}: ${member.name}`, code }];
}));

it('every example of the help runs, with the names of a real base', async () => {
  expect(examples.length).toBeGreaterThan(80);
  const code = examples.map((one) => `try { await (async () => {\n${one.code}\n})(); } catch (error) { console.error('FAILED ' + ${JSON.stringify(one.name)} + ': ' + error.message); }`).join('\n');
  const run = await runScript(`${code}\noutput.set('end', true);`, answers, { inputs: { taskId: 'recOne' }, secrets: { MAIL_KEY: 'invented' } });
  expect(run.logs.filter((line) => line.startsWith('FAILED'))).toEqual([]);
  expect([run.error, run.outputs['end'], run.outputs['total']]).toEqual([null, true, 5]);
  // What they write really arrives.
  expect([...new Set(run.calls.map(({ name }) => name))].sort()).toEqual(['createRecords', 'deleteRecords', 'fetch', 'selectRecords', 'updateRecords']);
}, 30_000);

it('the editor knows everything that the runner calls missing', () => {
  const kinds: Record<string, string> = { classes: '' };
  for (const [owner, { names }] of Object.entries(MISSING)) {
    const kind = kinds[owner] ?? (owner === '' ? '' : `${owner[0]?.toUpperCase() ?? ''}${owner.slice(1)}`);
    expect(ABSENT[kind]?.flatMap((one) => one.names), kind).toEqual(expect.arrayContaining([...names]));
  }
});
