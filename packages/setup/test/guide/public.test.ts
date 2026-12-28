import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, it } from 'vitest';
import { restart } from '../../src/serverCommand.ts';
import type { Cloudflare } from '../../src/tunnel/cloudflare.ts';
import { folder } from '../world.ts';
import { withApp } from './installed.ts';
import { Visitor, freshSetting } from './world.ts';

const ID = '11111111-2222-3333-4444-555555555555';
/** Cloudflare as its program shows it. `signsIn` false: the person closes the browser. */
function madeUp({ duringSignIn = () => {}, signsIn = true, isThere = true, wasSignedIn = false, route = 'INF Added CNAME app.example.com which will route to this tunnel tunnelID=x', routeCode = 0 } = {}) {
  const certificate = join(folder(), 'cert', 'cert.pem');
  mkdirSync(dirname(certificate));
  if (wasSignedIn) writeFileSync(certificate, 'mine');
  const asked: string[] = [];
  const cloudflare: Cloudflare = { certificate, find: () => (isThere ? process.execPath : null), run: (_, args) => {
    asked.push(args.filter((one) => one !== certificate && one !== '--origincert').join(' '));
    if (args.includes('login')) { duringSignIn(); if (existsSync(certificate)) return Promise.resolve({ code: 1, said: 'You have an existing certificate' }); if (signsIn) writeFileSync(certificate, 'new'); return Promise.resolve({ code: signsIn ? 0 : 1, said: 'the browser was closed' }); }
    if (args.includes('create')) writeFileSync(args[args.indexOf('--credentials-file') + 1]!, JSON.stringify({ TunnelID: ID, TunnelSecret: 'x' }));
    return Promise.resolve(args.includes('route') ? { code: routeCode, said: route } : { code: 0, said: '' });
  } };
  return { cloudflare, asked, certificate };
}
async function world(options: Parameters<typeof madeUp>[0] & { hasFactor?: boolean } = {}) {
  const made = madeUp(options);
  const app = await withApp();
  // Where Cloudflare's program would be started, Node runs this file.
  writeFileSync(join(app.place.folder, 'tunnel'), "process.stderr.write('x INF Registered tunnel connection connIndex=0\\n'); setInterval(() => {}, 1000);");
  if (options.hasFactor !== false) writeFileSync(join(app.data, 'factor'), '');
  const zoe = await new Visitor({ ...app.setting, mode: 'app', cloudflare: made.cloudflare }).go('/public');
  return { ...app, ...made, zoe, opened: () => (existsSync(join(app.data, 'opened')) ? readFileSync(join(app.data, 'opened'), 'utf8') : null) };
}
const wish = { name: 'app', domain: 'example.com', yes: 'yes' };

it('puts ShareTable on the internet and takes it off again', async () => {
  const { zoe, place, asked, certificate, opened } = await world();
  expect(zoe.text).toContain('Anybody on the internet then sees the page where people sign in');
  await zoe.send('/public', wish);
  expect([zoe.path, zoe.title, opened()]).toEqual(['/public', 'On the internet at app.example.com', 'https://app.example.com --door-port 1024']);
  expect(asked.map((one) => one.replace(place.tunnelKey, 'KEY').replace(/sharetable-\w+/, 'NAME'))).toEqual(['tunnel login', 'tunnel create --credentials-file KEY NAME', `tunnel route dns ${ID} app.example.com`]);
  // The sign-in could change the whole domain, so it doesn't stay.
  expect(existsSync(certificate)).toBe(false);
  expect(readFileSync(place.tunnelSettings, 'utf8')).toBe(`tunnel: ${ID}\ncredentials-file: ${JSON.stringify(place.tunnelKey)}\ningress:\n  - hostname: app.example.com\n    service: http://127.0.0.1:1024\n  - service: http_status:404\n`);
  await expect.poll(() => place.state?.tunnel, { timeout: 8000 }).toBe('connected');
  expect((await zoe.go('/public')).text).toContain('The connection stands.');
  expect((await zoe.go('/home')).text).toContain('On the internet at app.example.com');
  await zoe.send('/public-off');
  expect([zoe.title, opened(), place.way, existsSync(place.tunnelKey), existsSync(place.tunnelSettings), place.isRunning]).toEqual(['It is off the internet', 'closed', null, false, false, true]);
  expect(zoe.text).toMatch(/the tunnel “sharetable-\w+”, and the entry for app\.example\.com/);
  await expect.poll(() => place.state?.tunnel, { timeout: 8000 }).toBeUndefined();
});
it('nobody signs in anywhere before everybody who manages it has a second factor', async () => {
  const { zoe, asked, place, opened, data } = await world({ hasFactor: false });
  await zoe.send('/public', wish);
  expect([asked, place.way, opened(), place.isRunning]).toEqual([[], null, null, true]);
  expect(zoe.text).toContain('needs a second factor');
  await zoe.send('/public-account');
  expect(zoe.gone).toMatch(/\/account$/);
  writeFileSync(join(data, 'factor'), '');
  expect((await zoe.send('/public', wish)).title).toBe('On the internet at app.example.com');
});
it.each([
  ['nobody signs in', { signsIn: false }, 'Nobody has signed in', false],
  ['the name is taken', { route: 'code: 1003, reason: An A, AAAA, or CNAME record with that host already exists.', routeCode: 1 }, 'leads somewhere else already', true],
  ['another domain was chosen', { route: 'INF Added CNAME app.example.com.other.org which will route to this tunnel' }, 'Another domain than that of app.example.com', true],
  ['Cloudflare says something else', { route: 'code: 500 <b>', routeCode: 1 }, 'This is what it said: code: 500 <b>', true],
])('%s: it is said, and nothing is left behind', async (_, options, words, wasMade) => {
  const { zoe, asked, place, certificate, opened } = await world(options);
  await zoe.send('/public', wish);
  expect(zoe.text).toContain(words);
  expect([place.way, existsSync(place.tunnelKey), existsSync(certificate), opened(), place.isRunning, asked.includes(`tunnel delete -f ${ID}`)]).toEqual([null, false, false, null, true, wasMade]);
});
it('a sign-in of the person from before may be for another domain, so it isn’t used, and stays as it is', async () => {
  const { zoe, asked, certificate } = await world({ wasSignedIn: true });
  await zoe.send('/public', wish);
  expect([zoe.title, asked.includes('tunnel login'), readFileSync(certificate, 'utf8'), readdirSync(dirname(certificate))]).toEqual(['On the internet at app.example.com', true, 'mine', ['cert.pem']]);
});
it.each([['none', ''], ['one of the person', 'mine']])('after a try that was cut off, our sign-in goes and there is %s again', async (_, before) => {
  const { zoe, certificate } = await world();
  writeFileSync(certificate, 'ours, which can change the whole domain');
  writeFileSync(`${certificate}.before-sharetable`, before);
  await zoe.send('/public', wish);
  expect([zoe.title, readdirSync(dirname(certificate))]).toEqual(['On the internet at app.example.com', before === '' ? [] : ['cert.pem']]);
});
it('somebody who manages it lost the second factor while it was made: all of it is taken back, and the entry at Cloudflare is named', async () => {
  let data = '';
  const { zoe, asked, place, certificate, opened, ...rest } = await world({ duringSignIn: () => { rmSync(join(data, 'factor')); } });
  data = rest.data;
  await zoe.send('/public', wish);
  expect(zoe.text).toContain('needs a second factor');
  expect(zoe.text).toContain('At Cloudflare an entry for app.example.com is left');
  expect([place.way, existsSync(place.tunnelKey), existsSync(certificate), opened(), place.isRunning, asked.at(-1)]).toEqual([null, false, false, null, true, `tunnel delete -f ${ID}`]);
});
it('the files can’t be written: the door is closed again, and it is said', async () => {
  const { zoe, asked, place, opened } = await world({ duringSignIn: () => { mkdirSync(join(folderOf(), 'tunnel.yml.new'), { recursive: true }); } });
  function folderOf(): string { return place.folder; }
  await zoe.send('/public', wish);
  expect(zoe.text).toContain('ShareTable couldn’t be opened for it');
  expect([place.way, existsSync(place.tunnelKey), opened(), place.isRunning, asked.at(-1)]).toEqual([null, false, 'closed', true, `tunnel delete -f ${ID}`]);
});
it('says what becomes of the way in that others use now, and brings it back', async () => {
  const { zoe, data, place, system } = await world();
  writeFileSync(join(data, 'network'), '');
  await restart({ place, system });
  await expect.poll(() => place.state?.door?.port, { timeout: 5000 }).toBe(4343);
  expect((await zoe.go('/public')).text).toContain('Devices in your own network then use the new address too');
  await zoe.send('/public', wish);
  await zoe.send('/public-off');
  expect(zoe.text).toContain('Devices in your own network open ShareTable as they did before');
});
it('without the door of ShareTable behind it nothing runs, and the page says why nobody gets in', async () => {
  const { zoe, data, place, system } = await world();
  await zoe.send('/public', wish);
  await expect.poll(() => place.state?.tunnel, { timeout: 8000 }).toBe('connected');
  writeFileSync(join(data, 'shut'), '');
  await restart({ place, system });
  await expect.poll(() => place.state?.tunnel, { timeout: 12_000 }).toBe('shut');
  expect((await zoe.go('/public')).text).toContain('Nobody gets in: ShareTable isn’t open for this address any more');
}, 30_000);
it('who removes ShareTable hears what is left at Cloudflare', async () => {
  const { zoe, opened, place } = await world();
  await zoe.send('/public', wish);
  expect((await zoe.go('/remove')).text).toContain('Its address on the internet, app.example.com, then leads nowhere.');
  await zoe.send('/remove');
  expect(zoe.text).toMatch(/the tunnel “sharetable-\w+”, and the entry for app\.example\.com/);
  expect([opened(), place.way]).toEqual(['closed', null]);
});
it('asks again for what can’t be right, without starting anything', async () => {
  const { zoe, asked } = await world();
  expect((await zoe.send('/public', { ...wish, domain: 'nothing' })).text).toContain('Write your domain without anything else');
  expect((await zoe.send('/public', { ...wish, name: 'www' })).page).toContain('value="www"');
  expect((await zoe.send('/public', { name: 'app', domain: 'example.com' })).text).toContain('Say yes first');
  expect(asked).toEqual([]);
});
it('says how to get the program of Cloudflare, and never fetches it', async () => {
  const { zoe, asked } = await world({ isThere: false });
  expect([zoe.text.includes('winget install --id Cloudflare.cloudflared'), asked]).toEqual([true, []]);
});
it('the setup asks for it: the account comes first, and no firewall is opened', async () => {
  const { setting, data, computer } = freshSetting({ cloudflare: madeUp().cloudflare });
  const zoe = await new Visitor(setting).send('/computer', { use: 'public' });
  await zoe.send('/data', { folder: data });
  expect([zoe.path, zoe.gone?.includes('/setup?for=me#'), computer.asked.some((one) => one.startsWith('open '))]).toEqual(['/opened', true, false]);
  expect(zoe.text).toContain('Next: your address on the internet');
  expect((await zoe.go('/public')).text).toContain('First make your account');
  writeFileSync(join(data, 'admin'), '');
  expect((await zoe.go('/public')).text).toContain('Your domain');
  rmSync(join(data, 'admin'));
});
