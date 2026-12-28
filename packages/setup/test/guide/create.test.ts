import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { stop } from '../../src/install.ts';
import type { madeUpSystem } from '../world.ts';
import { makeTables, release, textOf } from '../world.ts';
import { Visitor, freshSetting, madeUpComputer } from './world.ts';

it('makes a ShareTable for one person: three questions, then the account of the first admin', async () => {
  const { setting, place, computer, known, data } = freshSetting();
  const zoe = await new Visitor(setting).go('/');
  expect(zoe.title).toBe('What do you want to do?');
  expect((await zoe.go('/computer')).text).toContain('My own, only for me');
  await zoe.send('/computer', { use: 'me' });
  expect([zoe.path, zoe.page.includes(`value="${data}"`)]).toEqual(['/data', true]);
  await zoe.send('/data', { folder: data, autostart: 'yes' });
  const { port } = place.settings;
  expect(zoe.gone).toBe(`http://localhost:${port}/setup?for=me#code-for-the-first`);
  expect([place.settings, place.current, known.use]).toEqual([{ data, port, name: 'Test' }, '1.0.0', 'me']);
  expect((setting.system as unknown as { registered: string[] }).registered).toEqual(['Test']);
  // The firewall isn't opened, and nobody is asked about it.
  expect(computer.asked).toEqual(['menu', 'tab usual']);
});

it('opens the firewall for others, one port, and remembers it', async () => {
  const { setting, place, computer, data } = freshSetting({ doorPort: 41_343 });
  const zoe = new Visitor(setting);
  await zoe.send('/computer', { use: 'others' });
  await zoe.send('/data', { folder: data, autostart: 'yes' });
  expect([zoe.path, zoe.title, zoe.text.includes('belong to a company'), zoe.text.includes('choose “Private network”'), zoe.text.includes('twice')]).toEqual(['/firewall', 'Let others through the firewall', true, true, false]);
  expect(computer.asked).toEqual(['menu']);
  await zoe.send('/firewall', { do: 'allow' });
  expect(computer.asked).toEqual(['menu', 'open 41343', 'tab usual']);
  expect(place.settings.openPort).toBe(41_343);
  expect(zoe.gone).toMatch(/\/setup\?for=others#code-for-the-first$/);
});
it.each(['refused', 'skipped'])('goes on when the firewall stays closed: %s', async (how) => {
  const computer = madeUpComputer({ firewall: 'refused' });
  const { setting, place, data } = freshSetting({ computer, doorPort: 41_343 });
  const zoe = new Visitor(setting);
  await zoe.send('/computer', { use: 'always' });
  await zoe.send('/data', { folder: data, autostart: 'yes' });
  await zoe.send('/firewall', { do: how === 'refused' ? 'allow' : 'skip' });
  expect([zoe.path, zoe.title]).toEqual(['/firewall-closed', 'The firewall is still closed']);
  expect(zoe.text).toContain('netsh advfirewall firewall add rule name=ShareTable-41343 dir=in action=allow protocol=TCP localport=41343 profile=private');
  expect(computer.asked.filter((one) => one.startsWith('open'))).toHaveLength(how === 'refused' ? 1 : 0);
  await zoe.send('/finish');
  expect(zoe.gone).toMatch(/\/setup\?for=always#/);
  expect(place.settings.openPort).toBeUndefined();
});
it('asks for no administrator where a command is needed, and for nothing where the system asks itself', async () => {
  for (const [kind, end] of [['byHand', '/firewall-closed'], ['none', '/opened']] as const) {
    const { setting, place, data } = freshSetting({ computer: madeUpComputer({ kind }) });
    const zoe = new Visitor(setting);
    await zoe.send('/computer', { use: 'others' });
    await zoe.send('/data', { folder: data, autostart: 'yes' });
    expect([kind, zoe.path]).toEqual([kind, end]);
    await stop(place);
  }
});

it('has a way back from each question, and none that skips one', async () => {
  const { setting, files } = freshSetting();
  const zoe = new Visitor(setting);
  for (const [path, end] of [['/data', '/computer'], ['/firewall', '/'], ['/firewall-closed', '/'], ['/trust', '/connect'], ['/by-hand', '/connect'], ['/not-trusted', '/connect'], ['/working', '/'], ['/problem', '/']] as const) expect([path, (await zoe.go(path)).path]).toEqual([path, end]);
  expect((await zoe.send('/data', { folder: 'x' })).path).toBe('/computer');
  expect((await zoe.send('/firewall', { do: 'allow' })).path).toBe('/');
  await zoe.send('/computer', { use: 'others' });
  expect(zoe.page).toContain('href="computer"');
  await zoe.go('/computer');
  expect(zoe.page).toMatch(/value="others" required checked/);
  expect(zoe.page).toContain('href="./"');
  for (const [path, form] of [['/computer', {}], ['/computer', { use: 'everybody' }]] as const) expect((await zoe.send(path, form)).text).toContain('Choose one of the three.');
  expect((await zoe.go('/nowhere')).isThere).toBe(false);
  expect((await zoe.go('/__proto__')).isThere).toBe(false);
  expect(files()).toEqual(['app']);
});

it('says at once why a folder is no good, and what to do', async () => {
  const { setting, here, place, data } = freshSetting();
  const zoe = await new Visitor(setting).send('/computer', { use: 'me' });
  mkdirSync(join(here, 'Letters'));
  writeFileSync(join(here, 'Letters', 'letter.txt'), 'mine');
  for (const [folder, says] of [['', 'Write all of it, such as'], ['data', 'Write all of it, such as'], ['\\\\server\\share', process.platform === 'win32' ? 'network drive' : 'Write all of it'], [join(here, 'Dropbox', 'x'), 'no cloud copies'], [join(place.folder, 'data'), 'folder of its own'], [join(here, 'Letters'), 'has other things in it'],
    [join(here, 'Letters', 'letter.txt'), 'This is a file'], [join(here, 'Meine Ablage', 'x'), 'no cloud copies']] as const) {
    await zoe.send('/data', { folder });
    expect([zoe.path, zoe.text.includes(says)], `${folder}: ${zoe.text}`).toEqual(['/data', true]);
    expect(zoe.page).toContain('role="alert"');
    expect(zoe.page).toContain('href="computer"');
  }
  await zoe.send('/data', { folder: '"><script>alert(1)</script>' });
  expect(zoe.page).not.toContain('<script>alert');
  expect(existsSync(place.folder)).toBe(false);
  mkdirSync(data);
  writeFileSync(join(data, 'sharetable.db'), '');
  expect((await zoe.send('/data', { folder: data })).text).toContain('damaged or empty');
  expect(existsSync(place.folder)).toBe(false);
  rmSync(join(data, 'sharetable.db'));
  // Tables from before are gone on with, and the person is told.
  makeTables(data, '');
  expect((await zoe.go('/data')).text).toContain('tables from before');
});

it('takes the next port if another program has the usual one', async () => {
  const { setting, place, data } = freshSetting();
  const other = createServer().listen(setting.wanted.port, '127.0.0.1');
  const zoe = await new Visitor(setting).send('/computer', { use: 'me' });
  await zoe.send('/data', { folder: data, autostart: 'yes' });
  other.close();
  expect(place.settings.port).toBeGreaterThan(setting.wanted.port);
  expect(zoe.gone).toContain(`:${place.settings.port}/setup`);
});

it('says when it does not start, and shows the way on', async () => {
  const { setting, data } = freshSetting({ behaviour: 'broken' });
  const zoe = await new Visitor(setting).send('/computer', { use: 'me' });
  await zoe.send('/data', { folder: data, autostart: 'yes' });
  expect([zoe.path, zoe.title]).toEqual(['/problem', 'This didn’t work']);
  expect(zoe.text).toContain('Restart the computer');
  expect(zoe.text).toContain('the change 1.0.0 failed');
  // What was said to the person is gone once something else is done.
  expect((await zoe.go('/')).title).toBe('ShareTable is on this computer already');
});
it('has a way in and another try when the first start fails, also with another folder, until it has run', async () => {
  const { setting, here, place, computer, data } = freshSetting({ behaviour: 'broken' });
  const { registered } = setting.system as ReturnType<typeof madeUpSystem>;
  const zoe = await new Visitor(setting).send('/computer', { use: 'me' });
  await zoe.send('/data', { folder: data, autostart: 'yes' });
  expect([zoe.path, computer.asked, place.isUntried]).toEqual(['/problem', ['menu'], true]);
  await zoe.go('/');
  for (const one of ['action="open-here"', 'href="computer"']) expect(zoe.page).toContain(one);
  expect((await new Visitor({ ...setting, mode: 'app' }).go('/')).page).toContain('href="computer"');
  // Nobody may lose the way in because the first attempt had none.
  await zoe.send('/open-here');
  expect([zoe.path, computer.asked]).toEqual(['/problem', ['menu', 'menu']]);

  const better = join(here, 'better place');
  const again = await new Visitor({ ...setting, release: release('1.0.0', 'fresh') }).send('/computer', { use: 'me' });
  await again.send('/data', { folder: better, autostart: 'yes' });
  expect([again.gone?.includes('/setup?for=me#'), place.settings.data, place.isUntried, registered]).toEqual([true, better, false, ['Test']]);
  expect(textOf(data)).toBe('harmed');
  // From now on the folder stays what it is.
  for (const path of ['/computer', '/data'] as const) expect((await again.go(path)).path).toBe('/');
  expect((await again.go('/')).page).not.toContain('href="computer"');
});
it('says what did not work although the rest did, and only then goes on', async () => {
  const { setting, place, data } = freshSetting({ computer: { ...madeUpComputer(), addToMenu: () => Promise.reject(new Error('no menu')) } });
  const refuse = (): never => { throw new Error('refused'); };
  const zoe = await new Visitor({ ...setting, system: { ...setting.system, register: refuse, closeToOthers: refuse } }).send('/computer', { use: 'others' });
  await zoe.send('/data', { folder: data, autostart: 'yes' });
  expect([zoe.path, zoe.gone, place.state?.phase]).toEqual(['/not-all', null, 'running']);
  for (const one of ['It doesn’t start by itself', 'may be able to read its folders', 'isn’t in the menu']) expect(zoe.text).toContain(one);
  expect((await zoe.send('/not-all')).path).toBe('/firewall');
});
it('asks for the port that will be suggested for others: the next one, if another program has the usual one', async () => {
  const other = createServer().listen(0, '127.0.0.1');
  await new Promise((done) => { other.on('listening', done); });
  const { port } = other.address() as AddressInfo;
  const { setting, computer, data } = freshSetting({ doorPort: port });
  const zoe = await new Visitor(setting).send('/computer', { use: 'others' });
  await zoe.send('/data', { folder: data, autostart: 'yes' });
  await zoe.send('/firewall', { do: 'allow' });
  other.close();
  const [asked = ''] = computer.asked.filter((one) => one.startsWith('open'));
  expect(Number(asked.slice(5))).toBeGreaterThan(port);
});

it('updates the one that is here, and goes back if the new one is no good', async () => {
  const { setting, place, data } = freshSetting();
  const zoe = await new Visitor(setting).send('/computer', { use: 'me' });
  await zoe.send('/data', { folder: data, autostart: 'yes' });
  writeFileSync(join(data, 'admin'), '');

  const same = await new Visitor(setting).go('/');
  expect(same.text).toContain('nothing newer');
  expect(same.page).not.toContain('action="update"');
  expect((await same.go('/computer')).path).toBe('/');
  await same.send('/open-here');
  expect(same.gone).toBe(`http://localhost:${place.settings.port}/`);

  const newer = await new Visitor({ ...setting, release: release('1.1.0', 'fresh') }).go('/');
  expect(newer.text).toContain('Update to version 1.1.0');
  await newer.send('/update');
  expect([place.current, newer.gone]).toEqual(['1.1.0', `http://localhost:${place.settings.port}/`]);

  const bad = await new Visitor({ ...setting, release: release('1.2.0', 'broken') }).send('/update');
  expect([bad.path, bad.title, place.current]).toEqual(['/problem', 'The old version is back', '1.1.0']);
  expect(textOf(data)).toBe('');
});

it('speaks the language of the browser, or the one that was chosen', async () => {
  const { setting, known } = freshSetting();
  const zoe = await new Visitor(setting, '', ['de-AT', 'en']).go('/');
  expect([zoe.page.includes('lang="de"'), zoe.title]).toEqual([true, 'Was möchtest du tun?']);
  await zoe.go('/connect');
  await zoe.say('fr');
  expect([zoe.path, known.language, zoe.page.includes('<html lang="fr">')]).toEqual(['/connect', 'fr', true]);
  expect((await new Visitor(setting, '', ['de']).go('/')).page).toContain('<html lang="fr">');
});
