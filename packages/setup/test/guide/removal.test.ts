import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openApp } from '../../src/app/open.ts';
import { door } from '../join/world.ts';
import { madeUpSystem } from '../world.ts';
import { Visitor, freshSetting, madeUpComputer } from './world.ts';

async function installed(answers: Parameters<typeof madeUpComputer>[0] = {}) {
  const computer = madeUpComputer(answers);
  const world = freshSetting({ computer });
  const zoe = await new Visitor(world.setting).send('/computer', { use: 'others' });
  await zoe.send('/data', { folder: world.data, autostart: 'yes' });
  world.place.settings = { ...world.place.settings, openPort: 4344 };
  const { origin, authority } = await door();
  world.known.add({ origin, others: [], authority });
  computer.asked.length = 0;
  return { ...world, computer, host: new URL(origin).host, app: { ...world.setting, mode: 'app' as const } };
}

it('is offered in the app: says what goes and what stays, and takes back what the person had agreed to', async () => {
  const { app, computer, data, host, known, place } = await installed();
  const zoe = await new Visitor(app).go('/');
  expect(zoe.page).toContain('href="remove"');
  await zoe.go('/remove');
  for (const one of ['Your tables and files stay', data, host, 'administrator']) expect(zoe.text).toContain(one);
  expect(computer.asked).toEqual([]);
  await zoe.send('/remove');
  expect([zoe.path, computer.asked, existsSync(known.folder)]).toEqual(['/removed', ['close 4344', 'distrust'], false]);
  expect([zoe.text.includes(data), zoe.page.includes('data-page="last"'), zoe.page.includes('id="command"')]).toEqual([true, true, false]);
  // Its own program runs out of that folder, so the files go only once it has ended.
  expect([zoe.guide.isOver, place.isInstalled, existsSync(join(data, 'sharetable.db'))]).toEqual([true, true, true]);
});
it('goes on when somebody says no, and says how the rest is taken back', async () => {
  const { app, place, known } = await installed({ firewall: 'refused', distrust: 'refused' });
  const zoe = await new Visitor(app).send('/remove');
  for (const one of ['name=ShareTable-4344', 'certutil -user -delstore Root']) expect(zoe.text).toContain(one);
  // The person is not asked a second time by the command that follows.
  expect([place.settings.openPort, known.servers.length]).toEqual([undefined, 1]);
});
it('is not there for a setup file, and comes from Windows\' list of programs, but never from a website', async () => {
  const { setting, app, computer } = await installed();
  const setup = new Visitor(setting);
  expect([(await setup.go('/home')).page.includes('href="remove"'), (await setup.go('/remove')).path, (await setup.send('/remove')).path]).toEqual([false, '/home', '/home']);
  expect((await setup.go('/removed')).path).toBe('/home');
  expect((await new Visitor(app, 'remove').go('/')).path).toBe('/remove');
  expect((await new Visitor(app, 'sharetable:remove').go('/')).path).toBe('/connect');
  expect(computer.asked).toEqual([]);
});
it('starts the removal once the last page was shown and the app is closed', async () => {
  const { app, computer, place, setting } = await installed();
  const { removed } = setting.system as ReturnType<typeof madeUpSystem>;
  const over = openApp(app, 'remove', () => {});
  const address = async (): Promise<string> => { for (;;) { const one = computer.asked.find((what) => what.startsWith('window ')); if (one) return one.slice(7); await new Promise((done) => { setTimeout(done, 20); }); } };
  const page = await fetch(await address());
  expect(await page.text()).toContain('Remove ShareTable from this computer?');
  const live = await fetch(new URL('live?on=waiting', page.url));
  await fetch(new URL('remove', page.url), { method: 'POST', headers: { origin: new URL(page.url).origin }, body: new URLSearchParams() });
  while (!computer.asked.includes('distrust')) await new Promise((done) => { setTimeout(done, 20); });
  expect([removed, place.isWindowOpen]).toEqual([[], true]);
  const last = await fetch(new URL('removed', page.url));
  expect(await last.text()).toContain('ShareTable is being removed');
  expect((await fetch(new URL('style.css', page.url))).status).toBe(200);
  await live.body?.cancel();
  expect(await over).toBe(true);
  expect([removed, place.isWindowOpen]).toEqual([[place.command], false]);
});
