import { request } from 'node:http';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { BODY_LIMITS, routeList } from '@toastable/shared';
import type { RouteName } from '@toastable/shared';
import { baseId, p, tables } from '../records/fixture.ts';
import { contentSite } from '../handlers/contentSite.ts';
import type { ContentSite, Member } from '../handlers/contentSite.ts';

const { projects } = tables;
const RECORDS = `/api/v1/bases/${baseId}/tables/${projects}/records`;
const json = { 'content-type': 'application/json' };
const post = async (s: ContentSite, headers: Record<string, string>, url: string, body: string, more: object = {}) => {
  const answer = await fetch(`http://127.0.0.1:${s.port}${url}`, { method: 'POST', headers: { ...json, ...headers }, body, ...more });
  return (await answer.json() as { error?: { code: string } }).error?.code ?? answer.status;
};
/** Announces a body of this size and sends none of it. */
const announce = (s: ContentSite, { headers }: Member, path: string, bytes: number) => new Promise<number | undefined>((resolve) => {
  const sending = request({ port: s.port, host: '127.0.0.1', method: 'POST', path, headers: { ...headers, ...json, 'content-length': bytes } }, (answer) => { answer.resume(); resolve(answer.statusCode); sending.destroy(); });
  sending.on('error', () => undefined);
  sending.flushHeaders();
});
const people = async () => {
  const s = await contentSite();
  return { s, ben: await s.member('Bert', 'editor'), vera: await s.member('Vera', 'viewer') };
};
/** Sent in two halves. `between` runs when the server has the first one. */
const slowly = (body: string, between: () => void | Promise<void>): object => ({
  duplex: 'half',
  body: Readable.toWeb(Readable.from((async function* halves() {
    yield Buffer.from(body.slice(0, 5));
    await new Promise((done) => { setTimeout(done, 100); });
    await between();
    yield Buffer.from(body.slice(5));
  })())),
});

describe('the body', () => {
  it('is not read for someone who is turned away, so a broken one makes no difference', async () => {
    const { s, ben, vera } = await people();
    const { cookie = '', origin = '' } = ben.headers;
    expect(await post(s, {}, RECORDS, '{broken')).toBe('notSignedIn');
    expect(await post(s, { cookie, origin }, RECORDS, '{broken')).toBe('wrongCsrfToken');
    expect(await post(s, vera.headers, RECORDS, '{broken')).toBe('notAllowed');
    expect(await post(s, ben.headers, RECORDS, '{broken')).toBe('invalidRequest');
    // Nobody waits for the rest of a large one either.
    const began = performance.now();
    expect(await post(s, {}, RECORDS, '[],'.repeat(3_000_000)).catch(() => 'closed')).toMatch(/notSignedIn|closed/);
    expect(performance.now() - began).toBeLessThan(1000);
  });
  it('may only be as large as the route says', async () => {
    const { s, ben } = await people();
    const filled = (bytes: number) => JSON.stringify({ records: [{ fields: { [p.name]: 'x' } }] }).padEnd(bytes, ' ');
    expect(await post(s, ben.headers, RECORDS, filled(BODY_LIMITS.bulk))).toBe(200);
    expect(await announce(s, ben, RECORDS, BODY_LIMITS.bulk + 1)).toBe(413);
    expect(await announce(s, ben, `${RECORDS}/delete`, BODY_LIMITS.usual + 1)).toBe(413);
    expect(await post(s, ben.headers, `${RECORDS}/delete`, filled(BODY_LIMITS.usual))).toBe('invalidRequest');
  });
  it('may be large only where that is needed', () => {
    const named = (takes: string): RouteName[] => routeList.filter((route) => route.takes === takes).map(({ name }) => name).sort();
    expect({ bulk: named('bulk'), large: named('large'), file: named('file') }).toEqual({
      bulk: ['addExtensionFile', 'createRecords', 'updateExtension', 'updateRecords', 'upsertRecords'],
      large: ['changeSync', 'createAutomation', 'createExtensionPlace', 'createField', 'createPage', 'createSync', 'createTable', 'createToken', 'createView',
        'linkNewRecords', 'listRecords', 'planSharing', 'previewSharing', 'queryRecords', 'sendForm', 'setRecordRule', 'shareInterface', 'startImport', 'submitForm', 'updateAutomation', 'updateExtensionPlace', 'updateField', 'updateGroup', 'updatePage', 'updateToken', 'updateView'],
      file: ['addImportFile', 'uploadAttachment', 'uploadForForm', 'uploadPicture', 'uploadToForm'],
    });
    // From strangers only what fills in a form or one record, and what a list with many fields and conditions needs. The handler looks at the link before it takes a file.
    expect(routeList.filter((route) => route.takes && route.guard.kind === 'public').map(({ name }) => name).sort()).toEqual(['sendForm', 'uploadToForm', 'viewChange', 'viewCreate', 'viewRecords']);
    expect(named('usual').sort()).toEqual(['viewChange', 'viewCreate', 'viewRecords']);
  });
});

describe('what changes while the body arrives', () => {
  const body = JSON.stringify({ records: [{ fields: { [p.name]: 'late' } }] });
  const send = (s: ContentSite, who: Member, between: () => void) => post(s, who.headers, RECORDS, '', slowly(body, between));
  it('counts: a role that was taken away, a session that has ended', async () => {
    const { s, ben } = await people();
    expect(await send(s, ben, () => undefined)).toBe(200);
    expect(await send(s, ben, () => { s.w.db.prepare("UPDATE role_grants SET role = 'viewer' WHERE principal_id = ?").run(ben.id); })).toBe('notAllowed');
    expect(await send(s, await s.member('Carla', 'editor'), () => { s.w.db.exec('DELETE FROM sessions'); })).toBe('notSignedIn');
    expect(Number(s.w.db.prepare("SELECT count(*) AS n FROM records WHERE table_id = ?").get(projects)?.['n'])).toBe(1);
  });
});
