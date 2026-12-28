import { afterEach, expect, it } from 'vitest';
import { constants } from 'node:os';
import { SCRIPT_CUT } from '@sharetable/shared';
import { office } from './office.ts';
import { from, script } from '../automations/running.ts';

let stop: (() => Promise<void>) | null = null;
afterEach(async () => { await stop?.(); stop = null; });

const VALUE = 'ghp_Zq81mW';
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'];
const hex = (text: string): string => Buffer.from(text).toString('hex');

/** Whoever decides what a script writes, here the name of a record, tries all next letters at once and looks which one is hidden. */
it.each([['a “…” that somebody typed', '…'], ['the sign with which the runner says that it cut', SCRIPT_CUT]])('whoever may only build automations does not learn a secret from what the console hides before %s', async (_, sign) => {
  const o = await office({ scripts: { priority: constants.priority.PRIORITY_NORMAL } });
  stop = () => o.running.stop();
  await o.person('ben', 'editor', { builds: true, scripts: true });
  // Neither the secret nor scripts.
  await o.person('dora', 'editor', { builds: true });
  await o.must('ben', 'POST', `${o.inBase}/secrets`, { name: 'TOKEN', value: VALUE });
  const theirs = script("const key = input.secret('TOKEN'); console.log('Now at ' + input.config().name);", { inputs: { name: from('trigger', 'cells', o.name) }, secretNames: ['TOKEN'] });
  const { id } = await o.must('ben', 'POST', o.all, { name: 'Send', draft: { trigger: { type: 'recordCreated', tableId: o.tasks }, steps: [theirs] } });
  await o.must('ben', 'POST', `${o.all}/${id}/publish`, { andSwitchOn: true });
  expect((await o.must('dora', 'GET', `${o.inBase}/secrets`).catch(() => ({ secrets: [] }))).secrets).toEqual([]);

  /** What Dora reads in the console when she makes a record with this name. */
  const shown = async (name: string): Promise<string> => {
    await o.add(o.tasks, { [o.name]: name }, 'dora');
    await o.settled();
    const { runs } = await o.must('dora', 'GET', `${o.inBase}/runs`);
    const run = await o.run(runs[0].id, 'dora');
    expect(run.status, JSON.stringify(run)).toBe('succeeded');
    return run.steps[0]?.console?.replace('Now at ', '') ?? '';
  };
  expect(await shown('House'), 'control').toBe('House');

  // She only knows how such keys begin.
  let known = 'ghp_';
  while (known.length < 40) {
    const answers = (await shown(LETTERS.map((letter) => `${hex(known + letter)}${sign}`).join(''))).split('…');
    const hits = LETTERS.filter((_, nr) => answers[nr]?.includes('[secret'));
    // None: a wrong beginning. All: the whole secret stands in each of them.
    if (hits.length !== 1) break;
    known += hits[0];
  }
  expect(known, 'what Dora has found out').toBe('ghp_');
}, 30_000);
