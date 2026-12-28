import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect, it } from 'vitest';
import type { Setting } from '../../src/guide/context.ts';
import { stop } from '../../src/install.ts';
import { folder, makeTables, release, textOf } from '../world.ts';
import type { madeUpSystem } from '../world.ts';
import { Visitor, freshSetting, madeUpComputer } from './world.ts';

/** Made with the setup itself. Afterwards the tables have something in them. */
async function installed(more: Parameters<typeof freshSetting>[0] = {}) {
  const world = freshSetting({ behaviour: 'quiet', ...more });
  const zoe = await new Visitor(world.setting).send('/computer', { use: 'me' });
  await zoe.send('/data', { folder: world.data, autostart: 'yes' });
  await stop(world.place);
  rmSync(join(world.data, 'sharetable.db'));
  makeTables(world.data, 'the tables');
  const computer = world.setting.computer as ReturnType<typeof madeUpComputer>;
  computer.asked.length = 0;
  const program = (name: string): string => join(world.place.version('1.0.0'), name);
  return { ...world, computer, program, system: world.setting.system as ReturnType<typeof madeUpSystem>, tables: () => textOf(world.data) };
}
const open = (setting: Setting, more: Partial<Setting> = {}): Promise<Visitor> => new Visitor({ ...setting, ...more }).go('/');

it('offers to repair with the same version, to update with a newer one, and neither with an older one', async () => {
  const { setting, program } = await installed();
  const [older, newer] = [release('0.9.0', 'quiet'), release('1.1.0', 'quiet')];
  const offers = async (more: Partial<Setting> = {}): Promise<boolean[]> => { const { page } = await open(setting, more); return ['href="repair"', 'action="update"', 'action="open-here"', 'href="computer"'].map((one) => page.includes(one)); };
  expect([await offers(), await offers({ release: newer }), await offers({ release: older })]).toEqual([[true, false, true, false], [false, true, true, false], [false, false, true, false]]);
  rmSync(program('server.js'));
  // What is damaged can't be opened, and nothing is ever made anew beside it.
  expect([await offers(), await offers({ release: newer }), await offers({ release: older })]).toEqual([[true, false, false, false], [false, true, false, false], [false, false, false, false]]);
  expect((await open(setting)).text).toContain('A part of it is missing');
  expect((await open(setting, { release: older })).text).toContain('open the setup file of version 1.0.0');
  const old = await open(setting, { release: older });
  for (const path of ['/repair', '/computer', '/data', '/repaired']) expect([path, (await old.go(path)).path]).toEqual([path, '/']);
  expect((await old.send('/repair')).path).toBe('/');
});
it('repairs, and says in the end what it did', async () => {
  const { setting, place, program, computer, data, system, tables } = await installed();
  for (const file of [program('manage.js'), place.command, join(place.folder, 'current')]) rmSync(file);
  const zoe = await open(setting);
  await zoe.go('/repair');
  expect([zoe.title, zoe.page.includes('name="folder"'), zoe.page.includes('name="autostart"'), zoe.text.includes('nothing in them is changed')]).toEqual(['Repair ShareTable', false, false, true]);
  await zoe.send('/repair');
  expect([zoe.path, zoe.title]).toEqual(['/repaired', 'ShareTable is repaired']);
  for (const one of ['The program files were missing or damaged', 'What starts ShareTable was missing', 'knows again which version runs', 'is in the menu', 'It starts by itself when', 'Your tables were copied', `http://localhost:${place.settings.port}`, data, 'before-update']) expect(zoe.text).toContain(one);
  expect(zoe.text).not.toContain('firewall');
  expect([computer.asked, system.registered, tables()]).toEqual([['menu'], ['Test'], 'the tables']);
  await zoe.send('/repaired');
  expect([zoe.path, zoe.gone]).toEqual(['/opened', `http://localhost:${place.settings.port}/`]);
});
it('never switches on what may have been switched off, without being asked to', async () => {
  const { setting, system } = await installed();
  system.unregister('Test', '');
  const zoe = await open(setting);
  expect((await zoe.go('/repair')).text).toContain('maybe somebody switched it off on purpose');
  expect(zoe.page).not.toMatch(/name="autostart"[^>]*checked/);
  await zoe.send('/repair');
  expect([system.registered, zoe.text.includes('That stayed as it was')]).toEqual([[], true]);
  await zoe.send('/repair', { autostart: 'yes' });
  expect([system.registered, zoe.text.includes('It starts by itself')]).toEqual([['Test'], true]);
});
it.each(['1.0.0', '1.1.0'])('asks where the tables are if the settings are lost, and takes no folder without tables just like that: file of %s', async (version) => {
  const { setting, place, here, data, tables } = await installed();
  writeFileSync(join(place.folder, 'settings.json'), 'damaged');
  const moved = join(here, 'my tables');
  renameSync(data, moved);
  const zoe = await open(setting, { release: version === '1.0.0' ? setting.release : release(version, 'quiet') });
  if (version === '1.0.0') await zoe.go('/repair'); else await zoe.send('/update');
  expect([zoe.path, zoe.title, zoe.page.includes(version === '1.0.0' ? '>Repair<' : 'Update to version 1.1.0')]).toEqual(['/repair', 'Where are your tables?', true]);
  mkdirSync(join(here, 'Letters'));
  writeFileSync(join(here, 'Letters', 'letter.txt'), 'mine');
  for (const [typed, says] of [['', 'Write all of it'], ['tables', 'Write all of it'], [join(here, 'Letters'), 'no tables of ShareTable in this folder'], [join(place.folder, 'x'), 'folder of its own']] as const) {
    await zoe.send('/repair', { folder: typed, empty: 'yes' });
    expect([zoe.path, zoe.text.includes(says), zoe.page.includes('role="alert"')], `${typed}: ${zoe.text}`).toEqual(['/repair', true, true]);
  }
  await zoe.send('/repair', { folder: data });
  expect([zoe.title, zoe.text.includes('everybody needs a new account'), place.settingsFound, zoe.page.includes('name="empty"')]).toEqual(['There are no tables in this folder', true, null, true]);
  await zoe.send('/repair', { folder: moved });
  expect([zoe.path === '/repaired' || zoe.gone !== null, place.settings.data, place.current, textOf(moved)]).toEqual([true, moved, version, 'the tables']);
  expect(() => tables()).toThrow();
});
it('asks as well if the folder of the tables is not there, and begins with empty ones once somebody has said so', async () => {
  const { setting, place, data } = await installed();
  const gone = join(folder(), 'gone');
  renameSync(data, gone);
  const zoe = await open(setting);
  await zoe.go('/repair');
  expect([zoe.text.includes('a disk that isn’t plugged in'), zoe.text.includes(data)]).toEqual([true, true]);
  await zoe.send('/repair', { folder: data });
  await zoe.send('/repair', { folder: data, empty: 'yes' });
  expect([zoe.path, place.settings.data, textOf(data), textOf(gone)]).toEqual(['/repaired', data, 'empty', 'the tables']);
});
it('the app says that the tables are gone, starts nothing without them, and is told where they are', async () => {
  const { setting, place, data, here } = await installed();
  const moved = join(here, 'my tables');
  renameSync(data, moved);
  const app = await open(setting, { mode: 'app' });
  expect([app.text.includes('It can’t start'), app.text.includes('a disk that isn’t plugged in'), app.page.includes('href="repair"'), app.text.includes('choose “Repair”')]).toEqual([true, true, true, false]);
  await app.send('/go-on');
  expect([app.path, app.title, existsSync(data)]).toEqual(['/problem', 'ShareTable doesn’t find your tables', false]);
  await app.go('/repair');
  expect([app.title, app.page.includes('href="backup"'), app.page.includes('Go on with this folder'), app.page.includes('autostart')]).toEqual(['Where are your tables?', true, true, false]);
  expect((await app.send('/repair', { folder: moved })).gone).toBe(`http://localhost:${place.settings.port}/`);
  expect([place.settings.data, textOf(moved), existsSync(data)]).toEqual([moved, 'the tables', false]);
  expect((await app.go('/repair')).path).toBe('/');
});
it('tables that are damaged are said to be, a copy is no answer, and nothing is begun beside them', async () => {
  const { setting, place, data, here } = await installed();
  await (await open(setting)).send('/repair');
  await stop(place);
  const [copy = ''] = readdirSync(join(data, 'before-update'));
  writeFileSync(join(data, 'sharetable.db'), '');
  const zoe = await open(setting);
  expect(zoe.text).toContain('damaged or empty');
  await zoe.go('/repair');
  expect([zoe.title, zoe.page.includes('href="backup"')]).toEqual(['Your tables are damaged', true]);
  for (const [folder, says] of [[data, 'in this folder is damaged or empty'], [join(data, 'before-update', copy), `Your tables are probably in ${data}`]] as const) {
    await zoe.send('/repair', { folder, empty: 'yes' });
    expect([zoe.path, zoe.text.includes(says)], zoe.text).toEqual(['/repair', true]);
  }
  await zoe.go('/backup');
  for (const one of ['restore --from', place.command, join(data, 'before-update', copy)]) expect(zoe.text).toContain(one);
  const fresh = join(here, 'fresh');
  expect((await zoe.send('/repair', { folder: fresh })).title).toBe('There are no tables in this folder');
  await zoe.send('/repair', { folder: fresh, empty: 'yes' });
  expect([zoe.path, place.settings.data, textOf(data)]).toEqual(['/repaired', fresh, '']);
});
it('says that something else starts under its name, and offers nothing about it', async () => {
  const { setting } = await installed();
  const zoe = await open(setting, { system: { ...setting.system, startsItself: () => 'foreign' } });
  await zoe.go('/repair');
  expect([zoe.text.includes('this computer starts something else'), zoe.page.includes('name="autostart"')]).toEqual([true, false]);
});
it('says why it still does not start, and where the tables are', async () => {
  const { setting, data, tables } = await installed();
  const zoe = await open(setting, { release: release('1.0.0', 'dead') });
  await zoe.send('/repair');
  expect([zoe.path, zoe.title, tables()]).toEqual(['/problem', 'ShareTable still doesn’t start', 'the tables']);
  for (const one of ['it can not start', data, 'Restart the computer']) expect(zoe.text).toContain(one);
  // The folder stands on the page for the person, never in the report.
  const manifest = join(zoe.guide.context.release, 'package.json');
  writeFileSync(manifest, JSON.stringify({ ...JSON.parse(readFileSync(manifest, 'utf8')) as object, bugs: { email: 'reports@example.org' } }));
  expect((await zoe.go('/problem')).page).toContain('href="report"');
  await zoe.go('/report');
  expect([zoe.text.includes('Where: setup, Repairing ShareTable'), zoe.text.includes('stillBroken'), zoe.text.includes(data), zoe.text.includes(basename(data))]).toEqual([true, true, false, false]);
});
it('only looks at the firewall, and leads to the page that opens it', async () => {
  for (const [answers, says] of [[{ hasOpened: true }, ''], [{ hasOpened: false }, 'may still keep others out'], [{ kind: 'byHand' }, 'can’t look into the firewall'], [{ kind: 'none' }, 'may ask again']] as const) {
    const { setting, place, computer } = await installed({ computer: madeUpComputer(answers) });
    place.settings = { ...place.settings, openPort: 4344 };
    const zoe = await open(setting, { release: release('1.0.0', 'open') });
    // That one answers nobody, so the page is shown as if it had.
    zoe.guide.context.repaired = { state: { phase: 'running', version: '1.0.0', at: '' }, data: '', copy: null, files: false, command: false, current: false, settings: false, autostart: 'kept' };
    place.state = { phase: 'running', version: '1.0.0', at: '', door: { port: 4344, link: 'x' } };
    await zoe.go('/repaired');
    expect([says, zoe.path, says === '' ? !zoe.text.includes('irewall') : zoe.text.includes(says), zoe.page.includes('href="firewall"')]).toEqual([says, '/repaired', true, says.includes('others out')]);
    expect(computer.asked).toEqual([]);
  }
});
it('the app says how to repair it, because it can not do it itself', async () => {
  const { setting, place, program } = await installed();
  const app = await open(setting, { mode: 'app' });
  expect(app.text).toContain('If it doesn’t start, open the setup file of version 1.0.0 again and choose “Repair”');
  expect((await app.go('/repair')).path).toBe('/');
  rmSync(program('server.js'));
  await app.send('/go-on');
  expect(app.path).toBe('/problem');
  expect((await app.go('/')).text).toContain('choose “Repair”');
  await stop(place);
  rmSync(join(place.folder, 'settings.json'));
  await app.go('/');
  expect([app.text.includes('a part of it is missing'), app.text.includes('choose “Repair”'), app.page.includes('href="computer"')]).toEqual([true, true, false]);
  expect((await app.go('/remove')).text).toContain('Your tables and files stay where they are');
});
