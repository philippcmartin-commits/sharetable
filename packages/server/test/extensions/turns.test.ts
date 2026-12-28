import { setTimeout as wait } from 'node:timers/promises';
import { newId } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { Turns } from '../../src/data/extensions/turns.ts';
import { filesWith, workshop } from './workshop.ts';

/** Reading this takes the translator until its limit of ten seconds. */
const SLOW = `export default ${'(a = '.repeat(60)}1${') => 1'.repeat(60)}`;

it('one person with drafts that take long does not keep everybody else from translating theirs', async () => {
  const w = await workshop();
  const make = async (name: string, code?: string): Promise<string> => {
    const { id } = await w.must('ada', 'POST', w.written, { name });
    await w.saveFiles(id, filesWith({}, code));
    return id;
  };
  const [slow, own] = [await make('Slow', SLOW), await make('Own')];
  await w.person('eve', 'owner');
  const eve = w.people.get('eve');
  await w.inWorkspace('eve', 'creator');
  await w.must('ada', 'PUT', `/workspaces/${w.workspaceId}/permissions`, { principal: { type: 'user', id: eve }, scope: { level: 'workspace', id: w.workspaceId }, permission: 'extension.edit' });
  await w.signIn('eve');
  // Six of up to 3000 requests that one person may send in a minute.
  const flood = Array.from({ length: 6 }, () => w.send('ada', 'POST', `${w.extensionAt(slow)}/preview`));
  await wait(200);
  const began = performance.now();
  await w.must('eve', 'POST', `${w.extensionAt(own)}/preview`);
  const waited = performance.now() - began;
  await Promise.all(flood);
  // At worst the two that run already have to end first.
  expect(waited).toBeLessThan(15_000);
}, 120_000);

describe('whose turn it is', () => {
  /** Works that end when they are told. What each did stands in `said`, in this order. */
  const line = (mostWaiting = 3) => {
    const turns = new Turns({ atOnce: 2, mostWaiting });
    const said: string[] = [];
    const ends = new Map<string, () => void>();
    const people = { ada: newId('user'), ben: newId('user'), eve: newId('user'), max: newId('user'), mia: newId('user') };
    const ask = (who: keyof typeof people, what: string, kind: 'preview' | 'publish' = 'preview'): void => {
      turns.run({ userId: people[who], kind }, () => new Promise<void>((resolve) => { said.push(`${what} begins`); ends.set(what, resolve); }))
        .then(() => { said.push(`${what} ends`); }, (error: { code: string }) => { said.push(`${what}: ${error.code}`); });
    };
    const end = async (what: string): Promise<void> => { await wait(0); ends.get(what)?.(); await wait(0); };
    return { ask, end, said };
  };
  it('one runs and one waits for each person, and the newest preview takes the place of the one that waits', async () => {
    const { ask, end, said } = line();
    for (const what of ['1', '2', '3']) ask('ada', what);
    ask('ben', 'b');
    await wait(0);
    expect(said).toEqual(['1 begins', 'b begins', '2: conflict']);
    ask('eve', 'e');
    await end('1');
    expect(said.slice(3).sort()).toEqual(['1 ends', '3 begins']);
    await end('b');
    expect(said.slice(5).sort()).toEqual(['b ends', 'e begins']);
  });
  it('a second place stays free for others, also while the first person has more', async () => {
    const { ask, end, said } = line();
    ask('ada', '1');
    ask('ada', '2');
    ask('ben', 'b');
    await end('b');
    ask('eve', 'e');
    await wait(0);
    expect(said).toEqual(['1 begins', 'b begins', 'b ends', 'e begins']);
  });
  it('a version that waits to be published is never replaced', async () => {
    const { ask, end, said } = line();
    ask('ada', '1');
    ask('ada', '2');
    ask('ada', 'version', 'publish');
    ask('ada', '3');
    ask('ada', 'again', 'publish');
    await wait(0);
    expect(said.sort()).toEqual(['1 begins', '2: conflict', '3: conflict', 'again: conflict']);
    await end('1');
    expect(said).toContain('version begins');
  });
  it('says so when the line is full, to whoever isn\'t in it yet', async () => {
    const { ask, end, said } = line(2);
    ask('ada', 'a');
    ask('ben', 'b');
    ask('eve', 'e');
    ask('max', 'm');
    ask('mia', 'i');
    ask('eve', 'e2');
    await wait(0);
    expect(said.toSorted()).toEqual(['a begins', 'b begins', 'e: conflict', 'i: busy']);
    await end('a');
    ask('mia', 'i2');
    await end('b');
    await end('e2');
    expect(said.filter((one) => one.endsWith('begins'))).toEqual(['a begins', 'b begins', 'e2 begins', 'm begins', 'i2 begins']);
  });
});
