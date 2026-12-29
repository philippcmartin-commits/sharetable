import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Visitor, freshSetting } from './world.ts';

function published() {
  const all = freshSetting();
  const file = join(all.setting.release, 'package.json');
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')) as object, repository: 'github:somebody/toastable' }));
  return all;
}

it('shows what to do for a server with Linux, with the address in the lines, and changes nothing here', async () => {
  const { setting, computer, files } = published();
  const before = files();
  const zoe = await new Visitor(setting).go('/');
  expect(zoe.page).toContain('href="rented"');
  await zoe.go('/rented');
  await zoe.send('/rented', { system: 'linux', host: ' https://Tables.Example.com/ ' });
  expect([zoe.path, zoe.title]).toEqual(['/rented-steps', 'Toastable at tables.example.com']);
  expect(zoe.text).toContain('sudo sh Toastable-Setup.run server tables.example.com');
  expect(zoe.text).toContain('https://github.com/somebody/toastable/releases/latest');
  expect([computer.asked, files()]).toEqual([[], before]);
});
it('leads to the same setup file on Windows and on a Mac', async () => {
  const zoe = new Visitor(freshSetting().setting);
  for (const [system, file] of [['windows', 'Toastable-Setup.exe'], ['mac', 'Toastable.dmg']] as const) {
    await zoe.send('/rented', { system, host: 'app.example.com' });
    expect(zoe.text).toContain(file);
    expect(zoe.text).toContain('“Create a new Toastable” and then “One that people reach over the internet”');
    // Nobody has said where this program is published.
    expect(zoe.text).not.toContain('github');
  }
});
it('takes nothing but an address, which ends up in a command', async () => {
  const zoe = new Visitor(published().setting);
  for (const host of ['', 'tables', '203.0.113.7', 'a.example.com; rm -rf /', '$(id).example.com', 'a b.example.com', '-a.example.com']) {
    await zoe.send('/rented', { system: 'linux', host });
    expect([host, zoe.path, zoe.text.includes('Write the whole address')]).toEqual([host, '/rented', true]);
  }
  expect((await zoe.send('/rented', { system: 'other', host: 'a.example.com' })).text).toContain('Choose one of them.');
  expect((await zoe.go('/rented-steps?system=linux&host=%24(id).example.com')).path).toBe('/rented');
});
