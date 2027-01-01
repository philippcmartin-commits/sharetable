import type { ServerResponse } from 'node:http';
import { describe, expect, it } from 'vitest';
import type { KeptReleases, UpdatesAnswer } from '@toastable/shared';
import { Updates } from '../../src/updates/updates.ts';
import type { UpdateAddresses } from '../../src/updates/updates.ts';
import { certificateFor } from '../mail/certificate.ts';
import { sendJson } from '../moving/web/client.ts';
import { web } from '../scripts/web.ts';
import type { Seen } from '../scripts/web.ts';

const HOUR = 3_600_000;
const HOME = { owner: 'invented', name: 'table' };
const release = (version: string, body = '### Fixed\n\n- Something') => ({ tag_name: `v${version}`, draft: false, prerelease: false, published_at: '2027-02-01T10:00:00Z', body });
type Answer = (request: Seen, response: ServerResponse) => void;

/** Asks a server of this test that stands in for GitHub. `gone`: nothing answers there any more. */
async function looking(answer: Answer, more: Partial<{ project: typeof HOME | null; addresses: Partial<UpdateAddresses['web']> }> = {}) {
  const { port, url, seen } = await web((...asked) => { answerNow(...asked); });
  let answerNow = answer;
  const state = { on: true, paused: false, ms: Date.parse('2027-03-01T08:00:00Z'), kept: undefined as unknown };
  const made = (installed = '0.3.0', project = more.project === undefined ? HOME : more.project) => new Updates({
    project, installed, addresses: { api: url, files: url, web: { hosts: [`127.0.0.1:${port}`], allowed: [{ host: '127.0.0.1', port }], resolve: () => Promise.reject(new Error('No name is looked up in a test')), ...more.addresses } },
    clock: () => state.ms, isOn: () => state.on, isPaused: () => state.paused, read: () => state.kept, write: (value: KeptReleases) => { state.kept = JSON.parse(JSON.stringify(value)); },
  });
  return { seen, state, made, updates: made(), answers: (next: Answer) => { answerNow = next; } };
}
const possible = (answer: UpdatesAnswer) => { if (!answer.isPossible) throw new Error('Not possible'); return answer; };

describe('looking for newer versions', () => {
  it('asks for one list, and says nothing about this installation', async () => {
    const { updates, seen } = await looking((_, response) => { sendJson(response, [release('0.4.0'), release('0.3.0')]); });
    expect(possible(updates.answer)).toMatchObject({ lookedAt: null, isFailed: false, newer: [], project: 'https://github.com/invented/table' });
    expect(await updates.lookNow()).toMatchObject({ isOn: true, installed: '0.3.0', lookedAt: '2027-03-01T08:00:00.000Z', isFailed: false, newer: [{ version: '0.4.0', date: '2027-02-01', address: 'https://github.com/invented/table/releases/tag/v0.4.0' }] });
    expect(seen).toHaveLength(1);
    const [{ method, path, headers, body } = { headers: {} } as Seen] = seen;
    expect([method, path, body]).toEqual(['GET', '/repos/invented/table/releases?per_page=20', '']);
    // Everything that is sent. A new header here has to be the same for everybody.
    expect({ ...headers, host: '' }).toEqual({ host: '', connection: expect.any(String), 'user-agent': 'Toastable', accept: 'application/vnd.github+json', ...('accept-encoding' in headers ? { 'accept-encoding': expect.any(String) } : {}) });
  });

  it('happens once a day, sooner after a failure, and not again after each start', async () => {
    const { updates, made, seen, state, answers } = await looking((_, response) => { sendJson(response, []); });
    const after = async (hours: number, one = updates): Promise<number> => { state.ms += hours * HOUR; await one.round(); return seen.length; };
    expect([await after(0), await after(0), await after(23.9), await after(0, made()), await after(0.1)]).toEqual([1, 1, 1, 1, 2]);
    answers((_, response) => { sendJson(response, { message: 'Too many' }, 403); });
    expect([await after(24), await after(0.9), await after(0.1), await after(0.5)]).toEqual([3, 3, 4, 4]);
    // A clock that was set back doesn't stop it for years.
    expect(await after(-5000)).toBe(5);
  });

  it('never happens without a project, while it is switched off, or by itself in a restored copy', async () => {
    const nowhere = await looking((_, response) => { sendJson(response, []); }, { project: null });
    await nowhere.updates.round();
    expect(nowhere.updates.answer).toEqual({ isPossible: false });
    await expect(nowhere.updates.lookNow()).rejects.toMatchObject({ code: 'conflict' });
    const { updates, seen, state } = await looking((_, response) => { sendJson(response, [release('0.4.0')]); });
    state.on = false;
    await updates.round();
    await expect(updates.lookNow()).rejects.toMatchObject({ code: 'conflict' });
    Object.assign(state, { on: true, paused: true });
    await updates.round();
    expect([nowhere.seen.length, seen.length, state.kept]).toEqual([0, 0, undefined]);
    // Somebody who asks wants an answer.
    expect(possible(await updates.lookNow()).newer).toHaveLength(1);
    state.on = false;
    expect(possible(updates.answer)).toMatchObject({ isOn: false, newer: [] });
  });

  it('is one request for several people, and nothing is kept if it is switched off meanwhile', async () => {
    const waiting: ServerResponse[] = [];
    const { updates, seen, state } = await looking((_, response) => { waiting.push(response); });
    const [both, until] = [Promise.all([updates.lookNow(), updates.lookNow(), updates.round()]), Date.now() + 5000];
    while (waiting.length === 0 && Date.now() < until) await new Promise((resolve) => { setTimeout(resolve, 5); });
    state.on = false;
    for (const response of waiting) sendJson(response, [release('0.4.0')]);
    await both;
    expect([seen.length, state.kept]).toEqual([1, undefined]);
  });

  it.each<[string, Answer]>([
    ['a refusal', (_, response) => { sendJson(response, { message: 'Not Found' }, 404); }],
    ['a page', (_, response) => { response.end('<html>'); }],
    ['something else than a list', (_, response) => { sendJson(response, { tag_name: 'v9.0.0' }); }],
    ['a server that is ill', (_, response) => { sendJson(response, [], 503); }],
    ['a broken connection', (_, response) => { response.destroy(); }],
    ['silence', () => {}],
    ['a list without an end', (_, response) => { response.writeHead(200, { 'content-type': 'application/json' }); response.end(`["${'x'.repeat(60_000)}"]`); }],
  ])('stays quiet after %s, and keeps what it knew and when', async (_, trouble) => {
    const { updates, seen, state, answers } = await looking((__, response) => { sendJson(response, [release('0.4.0')]); }, { addresses: { limits: { answerSeconds: 0.5, answerBytes: 50_000 } } });
    await updates.round();
    answers(trouble);
    state.ms += 24 * HOUR;
    await updates.round();
    expect(seen).toHaveLength(2);
    expect(possible(updates.answer)).toMatchObject({ lookedAt: '2027-03-01T08:00:00.000Z', isFailed: true, newer: [{ version: '0.4.0' }] });
  });

  it('follows no redirect, neither elsewhere nor on the same server', async () => {
    const other = await web((_, response) => { sendJson(response, [release('9.0.0')]); });
    const { updates, seen, answers } = await looking((_, response) => { response.writeHead(302, { location: `${other.url}/list` }).end(); });
    expect(possible(await updates.lookNow())).toMatchObject({ lookedAt: null, isFailed: true, newer: [] });
    answers(({ path }, response) => { if (path === '/list') sendJson(response, [release('9.0.0')]); else response.writeHead(301, { location: '/list' }).end(); });
    expect(possible(await updates.lookNow()).newer).toEqual([]);
    expect([seen.length, other.seen.length]).toEqual([2, 0]);
  });

  it('asks only the host on the list, and only one that proves who it is', async () => {
    const elsewhere = await looking((_, response) => { sendJson(response, [release('9.0.0')]); }, { addresses: { hosts: ['api.github.com'] } });
    expect(possible(await elsewhere.updates.lookNow())).toMatchObject({ isFailed: true, newer: [] });
    // As for the real one, there is no exception for a connection without encryption or in the own network.
    const plain = await looking((_, response) => { sendJson(response, [release('9.0.0')]); }, { addresses: { allowed: [] } });
    expect(possible(await plain.updates.lookNow())).toMatchObject({ isFailed: true, newer: [] });
    expect([elsewhere.seen, plain.seen]).toEqual([[], []]);
    // The certificate is trusted, only its name decides.
    const by = async (name: string) => {
      const certificate = certificateFor(name);
      const { port, seen } = await web((_, response) => { sendJson(response, [release('9.0.0')]); }, certificate);
      let kept: KeptReleases | null = null;
      const updates = new Updates({
        project: HOME, installed: '0.3.0', addresses: { api: `https://127.0.0.1:${port}`, files: '', web: { hosts: [`127.0.0.1:${port}`], allowed: [{ host: '127.0.0.1', port }], ca: certificate.cert } },
        clock: () => 0, isOn: () => true, isPaused: () => false, read: () => kept, write: (value) => { kept = value; },
      });
      return [possible(await updates.lookNow()).newer.length, seen.length];
    };
    expect([await by('elsewhere.example'), await by('127.0.0.1')]).toEqual([[0, 0], [1, 1]]);
  });

  it('knows nothing any more once the project lies elsewhere, and nothing newer once that version runs', async () => {
    const { updates, made, state } = await looking((_, response) => { sendJson(response, [release('0.4.0')]); });
    await updates.lookNow();
    expect(possible(made('0.4.0').answer)).toMatchObject({ newer: [], isFailed: false });
    expect(possible(made('0.3.0', { ...HOME, name: 'other' }).answer)).toMatchObject({ newer: [], lookedAt: null });
    state.kept = { something: 'else' };
    expect(possible(updates.answer)).toMatchObject({ newer: [], lookedAt: null });
  });

  it('ends at once when the server stops', async () => {
    const { updates, state } = await looking(() => {});
    const going = updates.round();
    await updates.close();
    await going;
    expect(state.kept).toBeUndefined();
  });
});
