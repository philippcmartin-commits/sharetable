import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { door } from '../join/world.ts';
import type { Setting } from '../../src/guide/context.ts';
import { Visitor, freshSetting, madeUpComputer } from './world.ts';

async function installed(use: string, more: Partial<Setting> = {}) {
  const world = freshSetting({ computer: madeUpComputer(), ...more });
  const zoe = await new Visitor(world.setting).send('/computer', { use });
  await zoe.send('/data', { folder: world.data, autostart: 'yes' });
  const computer = world.setting.computer as ReturnType<typeof madeUpComputer>;
  computer.asked.length = 0;
  return { ...world, computer, app: await new Visitor({ ...world.setting, mode: 'app' }).go('/'), url: `http://localhost:${world.place.settings.port}` };
}

it('shows the one that runs here, and leads to the account as long as there is none', async () => {
  const { app, computer, data, url, place } = await installed('me');
  for (const one of ['It is running', url, data, '1.0.0', 'Nobody has an account yet']) expect(app.text).toContain(one);
  // The code is told to the browser that needs it, not shown to whoever looks at the screen.
  expect(app.page).not.toContain('code-for-the-first');
  expect((await app.send('/go-on')).gone).toBe(`${url}/setup?for=me#code-for-the-first`);
  expect(app.page).not.toContain('code-for-the-first');
  writeFileSync(join(data, 'admin'), '');
  await app.send('/go-on');
  expect([app.path, app.gone, computer.asked]).toEqual(['/opened', `${url}/`, ['tab usual', 'tab usual']]);
  expect((await app.go('/home')).text).not.toContain('Nobody has an account yet');

  await app.send('/stop');
  expect([app.path, place.isRunning, app.text.includes('It is not running'), app.page.includes('action="stop"')]).toEqual(['/home', false, true, false]);
  await app.send('/go-on');
  expect([place.isRunning, app.gone, app.title]).toEqual([true, `${url}/`, 'ShareTable is running']);
  await app.send('/folder');
  expect(computer.asked.at(-1)).toBe('folder');
});
/** As the server says it (`src/run.ts`). */
const opened = ({ place }: Pick<Setting, 'place'>, given: NonNullable<Setting['place']['state']>['door']): void => { if (place.state) place.state = { ...place.state, door: given ?? null }; };
it.each(['me', 'others'])('has the link for others while the network is open, whatever this computer was meant for: %s', async (use) => {
  const { app, data, computer, url, place } = await installed(use);
  writeFileSync(join(data, 'admin'), '');
  expect((await app.go('/home')).text).toContain('Only this computer can open it now.');
  expect(app.text).not.toContain('firewall');
  await app.send('/others');
  expect([app.path, app.gone]).toEqual(['/opened', `${url}/first-steps?for=others`]);

  // 4343 was taken, so the first steps have opened the next one.
  opened({ place }, { port: 4344, link: 'https://studio-pc:4344/join#1.ab..' });
  await app.go('/home');
  for (const one of ['https://studio-pc:4344/join#1.ab..', 'may still keep others out']) expect(app.text).toContain(one);
  expect(app.text).not.toContain('Only this computer');
  await app.send('/firewall', { do: 'allow' });
  expect([app.path, computer.asked.slice(1), place.settings.openPort]).toEqual(['/', ['open 4344'], 4344]);
  expect(app.text).not.toContain('may still keep others out');

  // Another port later: the way that nobody needs any more is closed.
  opened({ place }, { port: 5000, link: 'https://studio-pc:5000/join#1.ab..' });
  expect((await app.go('/home')).text).toContain('may still keep others out');
  expect((await app.go('/firewall')).text).toContain('It asks twice');
  await app.send('/firewall', { do: 'allow' });
  expect([computer.asked.slice(2), place.settings.openPort]).toEqual([['close 4344', 'open 5000'], 5000]);
});
it('knows a program in front that lets others in, and a network where nobody gets through', async () => {
  const { app, data, place } = await installed('others');
  writeFileSync(join(data, 'admin'), '');
  opened({ place }, { port: null, link: 'https://tables.example.com/join#1...' });
  expect((await app.go('/home')).text).toContain('https://tables.example.com/join#1...');
  expect(app.text).not.toContain('firewall');
  opened({ place }, { port: 4343, link: null });
  expect((await app.go('/home')).text).toContain('nobody would get through right now');
});
it('leaves the firewall alone after somebody has opened it with a command', async () => {
  const { app, data, place, computer } = await installed('others', { computer: madeUpComputer({ kind: 'byHand' }) });
  writeFileSync(join(data, 'admin'), '');
  opened({ place }, { port: 4344, link: 'https://studio-pc:4344/join#1.ab..' });
  expect((await app.go('/home')).page).toContain('href="firewall-closed"');
  expect((await app.go('/firewall-closed')).text).toContain('localport=4344');
  await app.send('/firewall', { do: 'done' });
  expect([app.path, app.text.includes('may still keep others out'), place.settings.openPort, computer.asked]).toEqual(['/', false, 4344, []]);
});

it('opens the ShareTables of others at the address where they answer today, and nothing that is not in the list', async () => {
  const { origin, authority } = await door();
  const { setting, computer, known } = freshSetting({ mode: 'app' });
  known.add({ origin: 'https://127.0.0.1:1', others: [origin], authority });
  const zoe = await new Visitor(setting).go('/');
  await zoe.send('/open', { origin: 'https://127.0.0.1:1' });
  expect([zoe.path, zoe.title, zoe.gone, computer.asked]).toEqual(['/opened', 'You are connected', `${origin}/`, ['tab usual']]);
  await zoe.send('/open', { origin: 'https://evil.example' });
  expect(computer.asked).toHaveLength(1);
  known.add({ origin: 'https://127.0.0.1:2', others: [], authority: (await door()).authority });
  await zoe.send('/open', { origin: 'https://127.0.0.1:2' });
  expect([zoe.path, zoe.title, zoe.page.includes('href="home"')]).toEqual(['/problem', 'Nobody answers there', true]);
  expect(zoe.text).toContain('Is the other computer on?');
});
it('takes one out of the list together with its certificate, or not at all', async () => {
  const { origin, authority } = await door();
  const refusing = madeUpComputer({ distrust: 'refused' });
  const { setting, computer, known } = freshSetting({ mode: 'app' });
  known.add({ origin, others: [], authority });
  const zoe = await new Visitor({ ...setting, computer: refusing }).go(`/forget?origin=${encodeURIComponent(origin)}`);
  expect(zoe.title).toBe(`Remove ${new URL(origin).host} from this list?`);
  expect([refusing.asked, known.servers.length]).toEqual([[], 1]);
  await zoe.send('/forget', { origin });
  expect([zoe.path, known.servers.length]).toEqual(['/still-trusted', 1]);
  await new Visitor(setting).send('/forget', { origin });
  expect([computer.asked, known.servers]).toEqual([['distrust'], []]);
});
it('a computer with only the app can become one with a ShareTable of its own', async () => {
  const { origin, authority } = await door();
  const { setting, place, known, data } = freshSetting();
  known.add({ origin, others: [], authority });
  await new Visitor(setting).send('/update-app');
  expect(place.hasAppOnly).toBe(true);
  // Out of the folder of its own version, as the app runs.
  const app = await new Visitor({ ...setting, mode: 'app', release: place.version('1.0.0') }).go('/');
  expect(app.text).toContain('Create a new ShareTable');
  await app.send('/computer', { use: 'me' });
  await app.send('/data', { folder: data, autostart: 'yes' });
  expect([place.isInstalled, place.hasAppOnly, place.state?.phase, known.servers.length]).toEqual([true, false, 'running', 1]);
  expect(app.gone).toContain('/setup?for=me#');
});
