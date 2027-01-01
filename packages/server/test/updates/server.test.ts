import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { newId } from '@toastable/shared';
import type { Id } from '@toastable/shared';
import type { Running, StartOptions } from '../../src/app/start.ts';
import { PASSWORD } from '../accounts/world.ts';
import { browser, dataFolder, firstAdmin, NO_GITHUB, startIn } from '../app/client.ts';
import type { Browser } from '../app/client.ts';
import { sendJson } from '../moving/web/client.ts';
import { web } from '../scripts/web.ts';

const FILE = '# Top\n\n## Not released yet\n\n### New\n\n- Later\n\n## 0.2.0 (2027-01-15)\n\n### New\n\n- One (step 11)\n\n## 0.1.0 (2026-12-26)\n\n### New\n\n- First\n';
const DAY = 86_400_000;
type Updates = NonNullable<StartOptions['updates']>;
/** An installed version 0.2.0. */
function installed(data: string, more: Updates = {}, file = FILE): Updates {
  const changelog = join(data, 'changes.md');
  writeFileSync(changelog, file);
  return { changelog, isBuilt: true, manifest: { version: '0.2.0' }, addresses: NO_GITHUB, ...more };
}
const must = async (who: Browser, method: string, path: string, body?: unknown): Promise<any> => {
  const reply = await who.send(method, path, body);
  if (reply.status !== 200) throw new Error(`${method} ${path}: ${reply.status} ${reply.code}`);
  return reply.body;
};
async function person(running: Running, name: string, grant?: { level: string; id: string }): Promise<Browser> {
  const { accounts, store } = running.parts;
  const id: Id<'user'> = newId('user');
  accounts.data.users.add({ id, email: `${name}@example.com`, name, passwordHash: await accounts.passwords.hash(PASSWORD), createdAt: accounts.clock().toISOString() });
  if (grant) store.db.prepare("INSERT INTO role_grants (id, principal_type, principal_id, scope_level, scope_id, role, created_at) VALUES (?, 'user', ?, ?, ?, 'viewer', 't')").run(newId('grant'), id, grant.level, grant.id);
  const web = browser(running.url);
  await must(web, 'POST', '/session', { email: `${name}@example.com`, password: PASSWORD });
  return web;
}

it('tells each person which version runs and whether it is new to them, and nothing to somebody with an interface only', async () => {
  const data = dataFolder();
  const time = { ms: Date.parse('2027-01-10T12:00:00Z') };
  const running = await startIn(data, { clock: () => time.ms, updates: installed(data) });
  const { ada, workspaceId, baseId } = await firstAdmin(running);
  const page = (await must(ada, 'POST', `/bases/${baseId}/interfaces`, { name: 'Portal' })).id;
  const [reader, inWorkspace, nobody, onlyPage] = [
    await person(running, 'ben', { level: 'base', id: baseId }), await person(running, 'cleo', { level: 'workspace', id: workspaceId }), await person(running, 'dan'), await person(running, 'eve', { level: 'interface', id: page })];
  time.ms += 20 * DAY;
  // Everybody signs in anew, because so long nobody stays.
  for (const [who, name] of [[ada, 'ada'], [reader, 'ben'], [inWorkspace, 'cleo'], [nobody, 'dan'], [onlyPage, 'eve']] as const) await must(who, 'POST', '/session', { email: `${name}@example.com`, password: PASSWORD });
  const later = await person(running, 'finn', { level: 'base', id: baseId });
  const told = async (who: Browser): Promise<unknown> => (await must(who, 'GET', '/session')).installed;
  expect([await told(ada), await told(reader), await told(inWorkspace)]).toEqual(Array(3).fill({ version: '0.2.0', isUpdate: true, reportsTo: null }));
  // Who came after this version knows no other.
  expect(await told(later)).toEqual({ version: '0.2.0', isUpdate: false, reportsTo: null });
  expect([await told(nobody), await told(onlyPage)]).toEqual([null, null]);

  const news = await must(reader, 'GET', '/whats-new');
  // An installed program says nothing about what isn't released.
  expect(news).toMatchObject({ installed: '0.2.0', versions: [{ version: '0.2.0' }, { version: '0.1.0' }] });
  const [refused, unknown] = [await onlyPage.send('GET', '/whats-new'), await nobody.send('GET', '/whats-new')];
  expect([refused.status, refused.body, unknown.body]).toEqual([404, unknown.body, refused.body]);
  expect(JSON.stringify([refused.body, await must(onlyPage, 'GET', '/session')])).not.toMatch(/0\.2\.0|0\.1\.0/);

  // A base in the trash opens nothing any more.
  running.parts.store.db.prepare("UPDATE bases SET deleted_at = 't' WHERE id = ?").run(baseId);
  expect((await reader.send('GET', '/whats-new')).status).toBe(404);
});

it('from the source, shows what isn\'t released too; a file with a mistake stops nothing', async () => {
  const [one, two] = [dataFolder(), dataFolder()];
  const { ada } = await firstAdmin(await startIn(one, { updates: installed(one, { isBuilt: false }) }));
  expect((await must(ada, 'GET', '/session')).installed).toEqual({ version: null, isUpdate: false, reportsTo: null });
  expect(await must(ada, 'GET', '/whats-new')).toMatchObject({ installed: null, versions: [{ version: null, date: null }, { version: '0.2.0' }, { version: '0.1.0' }] });
  const { ada: other } = await firstAdmin(await startIn(two, { updates: installed(two, {}, FILE.replace('### New', '### Novel')) }));
  expect(await must(other, 'GET', '/whats-new')).toEqual({ installed: '0.2.0', versions: [], isPartlyEnglish: false });
  expect((await must(other, 'GET', '/session')).installed).toEqual({ version: '0.2.0', isUpdate: false, reportsTo: null });
});

it('says where error reports go, until an admin switches that off, and never to somebody with an interface only', async () => {
  const data = dataFolder();
  const bugs = { email: 'reports@example.org' };
  const running = await startIn(data, { updates: installed(data, { manifest: { version: '0.2.0', bugs } }) });
  const { ada, baseId } = await firstAdmin(running);
  const page = (await must(ada, 'POST', `/bases/${baseId}/interfaces`, { name: 'Portal' })).id;
  const [ben, eve, dan] = [await person(running, 'ben', { level: 'base', id: baseId }), await person(running, 'eve', { level: 'interface', id: page }), await person(running, 'dan')];
  const told = async (who: Browser): Promise<unknown> => (await must(who, 'GET', '/session')).installed?.reportsTo;
  expect([await told(ada), await told(ben), await told(eve), await told(dan)]).toEqual([bugs.email, bugs.email, undefined, undefined]);
  expect(JSON.stringify([await must(eve, 'GET', '/session'), await must(dan, 'GET', '/session')])).not.toContain(bugs.email);
  expect((await ben.send('PATCH', '/settings', { errorReports: false })).status).toBe(403);
  await must(ada, 'PATCH', '/settings', { errorReports: false });
  expect([await told(ada), await told(ben)]).toEqual([null, null]);
});

it('looks for a newer version only once it is switched on, and remembers it over a restart', async () => {
  const data = dataFolder();
  const github = await web((_, response) => { sendJson(response, [{ tag_name: 'v0.2.1', draft: false, prerelease: false, published_at: '2027-02-01T10:00:00Z', body: '### Security\n\n- A hole' }]); });
  const addresses = { api: github.url, files: github.url, web: { hosts: [`127.0.0.1:${github.port}`], allowed: [{ host: '127.0.0.1', port: github.port }] } };
  const updates = installed(data, { manifest: { version: '0.2.0', repository: 'invented/table' }, addresses });
  const running = await startIn(data, { updates });
  const { ada } = await firstAdmin(running);
  expect(await must(ada, 'GET', '/updates')).toEqual({ isPossible: true, isOn: false, installed: '0.2.0', project: 'https://github.com/invented/table', lookedAt: null, isFailed: false, newer: [], install: null });
  await running.parts.updates.round();
  expect([(await ada.send('POST', '/updates/look', {})).code, github.seen.length]).toEqual(['conflict', 0]);
  await must(ada, 'PATCH', '/settings', { askForUpdates: true });
  expect(await must(ada, 'POST', '/updates/look', {})).toMatchObject({ isOn: true, newer: [{ version: '0.2.1', isSecurity: true, isRepair: true }] });
  expect(github.seen).toHaveLength(1);
  // Nothing in it could tell one installation from another.
  const { accounts, store } = running.parts;
  const name = String(store.db.prepare('SELECT name FROM installation').get()?.['name']);
  expect(JSON.stringify(github.seen)).not.toMatch(new RegExp(`${name}|0\\.2\\.0|ada@|${accounts.encryptionKey.toString('hex')}`));
  // What is remembered is no setting.
  expect(await must(ada, 'GET', '/settings')).not.toHaveProperty('knownReleases');
  await running.stop();
  const again = await startIn(data, { updates });
  await again.parts.updates.round();
  const back = browser(again.url);
  await must(back, 'POST', '/session', { email: 'ada@example.com', password: PASSWORD });
  expect(await must(back, 'GET', '/updates')).toMatchObject({ newer: [{ version: '0.2.1' }] });
  expect(github.seen).toHaveLength(1);
});

it('installs only a version that is known, for an admin who has just entered the password', async () => {
  const data = dataFolder();
  const github = await web((request, response) => {
    if (request.path.startsWith('/repos/')) sendJson(response, [{ tag_name: 'v0.2.1', draft: false, prerelease: false, body: '' }]); else { response.statusCode = 404; response.end(); }
  });
  const addresses = { api: github.url, files: github.url, web: { hosts: [`127.0.0.1:${github.port}`], allowed: [{ host: '127.0.0.1', port: github.port }] } };
  const installer = { folder: join(data, 'download'), failed: null, ask: () => true, whenRefused: () => {} };
  const time = { ms: Date.parse('2027-03-01T08:00:00Z') };
  const running = await startIn(data, { clock: () => time.ms, updates: installed(data, { manifest: { version: '0.2.0', repository: 'invented/table', updateKeys: ['A'.repeat(43)] }, addresses, installer }) });
  // Before there is an admin it says that this can be chosen, and afterwards nothing of it.
  const setup = async (): Promise<unknown> => (await (await fetch(`${running.url}/api/v1/setup`)).json());
  expect(await setup()).toEqual({ needed: true, canLook: true });
  const { ada } = await firstAdmin(running);
  expect(await setup()).toEqual({ needed: false });
  const install = (version: string) => ada.send('POST', '/updates/install', { version });
  expect((await install('0.2.1')).code).toBe('conflict');
  await must(ada, 'PATCH', '/settings', { askForUpdates: true });
  await must(ada, 'POST', '/updates/look', {});
  expect([(await install('0.2.2')).code, (await install('0.2.0')).code, (await install('../0.2.1')).code]).toEqual(['conflict', 'conflict', 'invalidRequest']);
  time.ms += 11 * 60_000;
  expect((await install('0.2.1')).code).toBe('passwordNeeded');
  expect(github.seen.filter(({ path }) => !path.startsWith('/repos/'))).toEqual([]);
  await must(ada, 'POST', '/session/confirm', { password: PASSWORD });
  expect((await must(ada, 'POST', '/updates/install', { version: '0.2.1' })).install).toMatchObject({ doing: { version: '0.2.1', step: 'loading' } });
  for (let i = 0; i < 200 && (await must(ada, 'GET', '/updates')).install.doing; i += 1) await new Promise((done) => { setTimeout(done, 10); });
  expect((await must(ada, 'GET', '/updates')).install).toMatchObject({ doing: null, failed: { version: '0.2.1', trouble: 'notLoaded' } });
  const written = running.parts.store.db.prepare("SELECT details FROM audit_log WHERE action = 'installUpdate'").all().map(({ details }) => String(details));
  expect(written.at(-1)).toContain('0.2.1');
});

it('a copy without a project asks nobody, whatever the setting says', async () => {
  const { ada } = await firstAdmin(await startIn(dataFolder(), { updates: { manifest: { version: '0.2.0' }, addresses: NO_GITHUB } }));
  await must(ada, 'PATCH', '/settings', { askForUpdates: true });
  expect(await must(ada, 'GET', '/updates')).toEqual({ isPossible: false });
  expect((await ada.send('POST', '/updates/look', {})).code).toBe('conflict');
});

it('says it in the language of whoever asks, and in English what nobody has translated', async () => {
  const data = dataFolder();
  const translations = join(data, 'changes');
  mkdirSync(translations);
  writeFileSync(join(translations, 'de.json'), JSON.stringify({ One: 'Eins', Later: 'Später', First: 7 }));
  const { ada } = await firstAdmin(await startIn(data, { updates: installed(data, { translations }) }));
  const read = async (language: string): Promise<unknown[]> => {
    const { versions, isPartlyEnglish } = (await ada.send('GET', '/whats-new', undefined, { 'x-language': language })).body;
    return [versions.map(({ sections }: any) => sections[0].lines[0]), isPartlyEnglish];
  };
  expect(await read('de')).toEqual([[{ text: 'Eins', step: 11 }, { text: 'First', step: null }], true]);
  // The file for French is missing. That stops nothing, and nobody gets the German of the one before.
  expect(await read('fr')).toEqual([[{ text: 'One', step: 11 }, { text: 'First', step: null }], true]);
  expect(await read('en')).toEqual([[{ text: 'One', step: 11 }, { text: 'First', step: null }], false]);
});
