import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, hostname, userInfo } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { phrase } from '../../../shared/src/language/speech.ts';
import { SECRETS, secretsIn } from '../../../shared/test/reports/secrets.ts';
import type { Failure } from '../../src/join/find.ts';
import { lastErrors } from '../../src/guide/lastErrors.ts';
import { NotConnected } from '../../src/guide/reasons.ts';
import { Refusal } from '../../src/refusal.ts';
import { Visitor, freshSetting } from './world.ts';

const TO = 'reports@example.org';
const everySecret = Object.values(SECRETS).join(' ');
const AGENT = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0 ${everySecret}`;
const { account, folder } = SECRETS;
/** All of them, in the ways an error can have them, on every system. */
const TELLING = `Cannot open C:\\Users\\${account}\\${folder}\\a.db or /Users/${account}/${folder}: "${SECRETS.table}" ${everySecret} ${homedir()} ${userInfo().username} ${hostname()}
    at ${SECRETS.person} (C:\\Users\\${account}\\versions\\server.js:12:34)\n    at /home/${account}/versions/server.js:56:78`;
const button = 'Send an error report';

/** Something was installed here, with a data folder whose name tells something, and doesn't run now. */
function stopped(to: string | null = TO) {
  const world = freshSetting();
  const { place, setting, here, known } = world;
  const data = join(here, account, folder);
  const manifest = join(setting.release, 'package.json');
  writeFileSync(manifest, JSON.stringify({ ...JSON.parse(readFileSync(manifest, 'utf8')) as object, ...(to === null ? {} : { bugs: { email: to } }) }));
  mkdirSync(join(data, 'logs'), { recursive: true });
  mkdirSync(place.folder, { recursive: true });
  place.current = '1.0.0';
  place.settings = { data, port: 4399, name: SECRETS.computer };
  known.use = 'me';
  return { ...world, data, serverLog: join(data, 'logs', 'server.log') };
}
type Stopped = ReturnType<typeof stopped>;
async function afterFailing(world: Stopped, error: unknown, mode: 'setup' | 'app' = 'app') {
  const visitor = new Visitor({ ...world.setting, mode }, `https://${SECRETS.host}/join#${SECRETS.linkSecret}`);
  visitor.guide.context.work.start(phrase('Removing {name}', { name: everySecret }), phrase('This takes a moment.'), () => Promise.reject(error as Error));
  return visitor.go('/working');
}
const plain = (html: string): string => html.replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)));
const reportIn = ({ page }: Visitor): string => plain(/<textarea id="report"[^>]*>(.*?)<\/textarea>/s.exec(page)?.[1] ?? 'no report');
const mailIn = ({ page }: Visitor): string => decodeURIComponent(plain(/href="(mailto:[^"]*)"/.exec(page)?.[1] ?? 'no mail'));
/** Also the real names of the computer that runs this. */
const givenAway = (text: string): string[] => [...secretsIn(text), ...[homedir(), userInfo().username, hostname()].filter((name) => text.toLowerCase().includes(name.toLowerCase()))];

describe('the report', () => {
  it('has nothing private in it, wherever that stood', async () => {
    const world = stopped();
    world.known.add({ origin: `https://${SECRETS.host}`, authority: null, others: [] });
    world.place.state = { phase: 'waiting', version: '1.0.0', at: '', url: `http://${SECRETS.address}:4399`, setupCode: SECRETS.setupCode, problem: TELLING };
    writeFileSync(world.place.log, `2026-12-28T10:00:00.000Z The code is ${SECRETS.setupCode}\n2026-12-28T10:01:00.000Z The server ended. TypeError: ${TELLING}\n${TELLING}\n`);
    writeFileSync(world.serverLog, `${JSON.stringify({ at: '2026-12-28T10:02:00.000Z', requestId: SECRETS.id, userId: SECRETS.id, route: SECRETS.base, job: SECRETS.record, error: `RangeError: ${TELLING}` })}\n${JSON.stringify({ at: SECRETS.person, error: 'Error' })}\n`);
    // What the app shows of backups and snapshots has names of bases and folders in it.
    world.place.copies = { folders: [{ path: `E:\\${folder}`, good: null, copies: 0, damaged: 0, problem: null }], bases: [{ id: SECRETS.id, name: SECRETS.base, snapshots: [{ at: SECRETS.person, isByHand: true }] }] };
    for (const error of [new Error(TELLING), new Refusal('portUsed', TELLING), Object.assign(new Error(TELLING), { code: SECRETS.apiToken, name: SECRETS.person }), TELLING]) {
      const visitor = await (await afterFailing(world, error)).go('/report');
      const report = reportIn(visitor);
      expect([givenAway(report), givenAway(mailIn(visitor))]).toEqual([[], []]);
      for (const part of ['ShareTable 1.0.0', 'Where: app, Removing {name}', 'Last errors in the log of the program:', '10:01', 'Last errors in the log of the server:\n2026-12-28 10:02 RangeError', 'at server.js:12:34', 'at server.js:56:78']) expect(report).toContain(part);
    }
    const home = await new Visitor({ ...world.setting, mode: 'app' }).go('/report-home');
    expect([givenAway(reportIn(home)), givenAway(mailIn(home))]).toEqual([[], []]);
    expect(reportIn(home)).toMatch(/Where: app, first page[^]*What happened:\nError: Cannot open/);
  });
  it('says what was refused, by our own word for it', async () => {
    const world = stopped();
    expect(reportIn(await (await afterFailing(world, new Refusal('dataOnNetwork', ''), 'setup')).go('/report'))).toMatch(/Where: setup, Removing \{name\}[^]*Error dataOnNetwork/);
    expect(reportIn(await (await afterFailing(world, new NotConnected('otherCertificate' satisfies Failure))).go('/report'))).toContain('Error otherCertificate');
  });
  it('knows the browser and nothing else that it says', async () => {
    const { guide } = await afterFailing(stopped(), new Error('x'));
    const told = await guide.answer({ method: 'GET', path: '/report', form: new URLSearchParams(), query: new URLSearchParams(), languages: ['en'], agent: AGENT });
    const page = told && 'page' in told ? told.page : '';
    expect([page.includes('Browser: Edge 143'), secretsIn(page)]).toEqual([true, []]);
  });
  it('takes what the person writes, as text and no longer than fits', async () => {
    const visitor = await (await afterFailing(stopped(), new Error('x'))).send('/report', { doing: `<b>I</b> clicked "Open" & waited ${'ö'.repeat(3000)}` });
    expect(reportIn(visitor)).toContain('What I say about it:\n<b>I</b> clicked "Open" & waited öö');
    expect(visitor.page).not.toContain('<b>I</b>');
    expect(/ö+/.exec(reportIn(visitor))?.[0].length).toBeLessThan(1500);
    // The longest that the field takes, with signs that take the most room in a form, is still less than the window reads.
    expect(new URLSearchParams({ doing: '€'.repeat(Number(/maxlength="(\d+)"/.exec(visitor.page)?.[1])) }).toString().length).toBeLessThan(16_384);
  });
  it('is in the mail itself, or copied if it is too long for that', async () => {
    const visitor = await (await afterFailing(stopped(), 'Error')).go('/report');
    expect(mailIn(visitor).replaceAll('\r\n', '\n')).toBe(`mailto:${TO}?subject=ShareTable: error report&body=${reportIn(visitor)}`);
    expect(/<a[^>]*mailto:[^>]*>/.exec(visitor.page)?.[0]).not.toContain('data-copy');
    await visitor.send('/report', { doing: 'ö'.repeat(1500) });
    expect(mailIn(visitor)).toBe(`mailto:${TO}?subject=ShareTable: error report&body=Paste the report here. It is copied already.`);
    expect(/<a[^>]*mailto:[^>]*>/.exec(visitor.page)?.[0]).toContain('data-copy="report"');
  });
  it('says before anything else who gets it, by which way, and what it isn’t for', async () => {
    const { text } = await (await afterFailing(stopped(), new Error('x'))).go('/report');
    for (const one of ['the people who make ShareTable', 'they see your email address', 'ShareTable itself sends nothing', 'Not for security holes', 'SECURITY.md', TO]) expect(text).toContain(one);
  });
});

describe('the button', () => {
  it('stands beside a problem and beside a ShareTable that doesn’t run', async () => {
    const world = stopped();
    expect((await afterFailing(world, new Error('x'))).page).toContain('href="report"');
    const app = new Visitor({ ...world.setting, mode: 'app' });
    expect((await app.go('/home')).page).toContain('href="report-home"');
    const lock = world.place.lock();
    world.place.state = { phase: 'running', version: '1.0.0', at: '', url: 'http://localhost:9' };
    expect((await app.go('/home')).text).not.toContain(button);
    lock?.release();
  });
  it('is missing where nothing is wrong, and nothing can be reported before something failed', async () => {
    const world = stopped();
    expect((await afterFailing(world, new Refusal('sameVersion', 'x'))).text).not.toContain(button);
    expect((await new Visitor({ ...world.setting, mode: 'app' }).go('/report')).path).not.toBe('/report');
  });
  it.each([null, 'two@example.org,three@example.org'])('is missing everywhere if the program names no address: %s', async (to) => {
    const world = stopped(to);
    const visitor = await afterFailing(world, new Error('x'));
    expect([visitor.title, visitor.text.includes(button)]).toEqual(['This didn’t work', false]);
    expect((await visitor.go('/report')).isThere).toBe(false);
    const app = await new Visitor({ ...world.setting, mode: 'app' }).go('/home');
    expect([app.isThere, app.text.includes(button)]).toEqual([true, false]);
    expect((await app.go('/report-home')).isThere).toBe(false);
  });
});

describe('the last errors', () => {
  const names = (world: Stopped): string[][] => lastErrors(world.place).map(({ faults }) => faults.map(({ at, kind }) => `${at.slice(11, 16)} ${kind}`));
  const line = (minute: number, error?: string): string => `${JSON.stringify({ at: `2026-12-28T10:${minute}:00.000Z`, status: error === undefined ? 200 : 500, error })}\n`;
  it('are the newest five, each once, and nothing that went well', () => {
    const world = stopped();
    writeFileSync(world.serverLog, [line(10, 'Error at server.js:1:1'), ...Array.from({ length: 7 }, (_, index) => line(20 + index, `Error\n    at server.js:${index + 2}:1`)), line(30), 'half a li', '\n', line(31, 'Error\n    at server.js:5:1')].join(''));
    writeFileSync(world.place.log, '2026-12-28T10:00:00.000Z ShareTable runs at http://localhost:1\n2026-12-28T10:05:00.000Z TypeError: x\n    at server.js:1:2\n2026-12-28T10:06:00.000Z Goodbye\n');
    expect(names(world)).toEqual([['10:05 TypeError'], ['10:22 Error', '10:24 Error', '10:25 Error', '10:26 Error', '10:31 Error']]);
    expect(lastErrors(world.place)[0]?.faults[0]?.places).toEqual(['server.js:1:2']);
  });
  it('are found at the end of a long log, and a missing log is no problem', () => {
    const world = stopped();
    expect(names(world)).toEqual([[], []]);
    writeFileSync(world.serverLog, `${line(10, 'TypeError')}${line(11).repeat(8000)}${line(12, 'RangeError')}`);
    expect(names(world)).toEqual([[], ['10:12 RangeError']]);
  });
});
