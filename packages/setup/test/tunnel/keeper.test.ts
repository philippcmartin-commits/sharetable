import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { TunnelKeeper } from '../../src/tunnel/keeper.ts';
import { endLeftOver } from '../../src/tunnel/leftOver.ts';
import { atEnd, newPlace } from '../world.ts';

const ID = '11111111-2222-3333-4444-555555555555';
const DOOR = { address: 'https://app.example.com', port: 4343 };
/** In place of Cloudflare's program: Node, which runs the file "tunnel" in the folder of the program. */
function world(script: string) {
  const { place } = newPlace();
  mkdirSync(place.folder, { recursive: true });
  writeFileSync(join(place.folder, 'tunnel'), `const say = (line) => { process.stderr.write(line + '\\n'); };\nrequire('node:fs').appendFileSync('starts', process.argv.slice(2).join(' ') + '\\n');\n${script}`);
  const notes: string[] = [];
  const keeper = new TunnelKeeper(place, (text) => { notes.push(text); });
  atEnd(() => keeper.end());
  const open = (id = ID): void => { place.openWay({ host: 'app.example.com', id, name: 'sharetable-x', program: process.execPath, port: 4343 }, 'settings'); };
  return { place, keeper, notes, open, starts: () => readFileSync(join(place.folder, 'starts'), 'utf8').trim().split('\n') };
}
const until = (keeper: TunnelKeeper, state: TunnelKeeper['state']) => vi.waitFor(() => { keeper.look(DOOR); expect(keeper.state).toBe(state); }, { timeout: 8000, interval: 50 });

it('runs only while there is a way, and says when the connection stands and when it is lost', async () => {
  const { place, keeper, open, starts } = world(`say('2026-01-01T00:00:00Z INF Registered tunnel connection connIndex=0'); say('x INF Registered tunnel connection connIndex=1');
    setTimeout(() => { say('x WRN Lost connection connIndex=0'); say('x ERR Serve tunnel error connIndex=1'); }, 1200); setInterval(() => {}, 1000);`);
  keeper.look(DOOR);
  expect(keeper.state).toBeNull();
  open();
  keeper.look(DOOR);
  expect(keeper.state).toBe('trying');
  await until(keeper, 'connected');
  expect(starts()).toEqual([`--no-autoupdate --config ${place.tunnelSettings} run`]);
  await until(keeper, 'trying');
  place.closeWay();
  keeper.look(DOOR);
  expect([keeper.state, place.way]).toEqual([null, null]);
});
it('starts again after it has ended, with a pause, and at once for another tunnel', async () => {
  const { keeper, open, starts, notes } = world(`process.exit(3);`);
  open();
  await vi.waitFor(() => { keeper.look(DOOR); expect(notes).toContain('The tunnel ended: code 3'); }, { timeout: 5000, interval: 50 });
  for (let i = 0; i < 5; i += 1) keeper.look(DOOR);
  expect(starts()).toHaveLength(1);
  open(ID.replace('1', '9'));
  await vi.waitFor(() => { keeper.look(DOOR); expect(starts()).toHaveLength(2); }, { timeout: 1500, interval: 50 });
  await vi.waitFor(() => { keeper.look(DOOR); expect(starts()).toHaveLength(3); }, { timeout: 6000, interval: 50 });
});
it('writes down what went wrong, but no page that somebody opened', async () => {
  const { keeper, open, notes } = world(`say('x ERR Failed to dial'); say('x ERR error="refused" dest=https://app.example.com/secret-page'); say('x INF hello'); setInterval(() => {}, 1000);`);
  open();
  await vi.waitFor(() => { keeper.look(DOOR); expect(notes).toHaveLength(1); }, { timeout: 5000, interval: 50 });
  expect(notes).toEqual(['Tunnel: x ERR Failed to dial']);
});
it.each([['closed', undefined], ['for another address', { ...DOOR, address: 'https://other.example.com' }], ['at another port', { ...DOOR, port: 4344 }]])('ends when the door of ShareTable is %s, and begins again with it', async (_, door) => {
  const { keeper, open, starts } = world(`say('x INF Registered tunnel connection connIndex=0'); setInterval(() => {}, 1000);`);
  open();
  await until(keeper, 'connected');
  keeper.look(door);
  // For a moment that is usual, while the server starts.
  expect(keeper.state).toBe('trying');
  const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 6000);
  try { keeper.look(door); expect(keeper.state).toBe('shut'); } finally { now.mockRestore(); }
  expect(starts()).toHaveLength(1);
  await until(keeper, 'connected');
  expect(starts()).toHaveLength(2);
});
it('a file that is no program stops nothing either', async () => {
  const { place, keeper, notes } = world('');
  const program = join(place.folder, 'half.exe');
  writeFileSync(program, 'half of an update');
  place.openWay({ host: 'app.example.com', id: ID, name: 'n', program, port: 4343 }, '');
  await vi.waitFor(() => { keeper.look(DOOR); expect(notes.length).toBeGreaterThan(0); }, { timeout: 5000, interval: 50 });
  expect([keeper.state, notes[0]?.startsWith('The tunnel ended: ')]).toEqual(['trying', true]);
});
// On Windows it ends with the program that started it.
it.skipIf(process.platform === 'win32')('ends one that was left by a keeper that was killed, but no other program with its number', async () => {
  const { place } = world('setInterval(() => {}, 1000);');
  const run = (settings: string) => spawn(process.execPath, ['tunnel', settings], { cwd: place.folder, stdio: 'ignore' });
  const [ours, other] = [run(place.tunnelSettings), run('something else')];
  atEnd(() => { ours.kill('SIGKILL'); other.kill('SIGKILL'); });
  await vi.waitFor(() => { expect(readFileSync(join(place.folder, 'starts'), 'utf8').trim().split('\n')).toHaveLength(2); }, { timeout: 5000 });
  place.tunnelRuns = other.pid!;
  endLeftOver(place);
  place.tunnelRuns = ours.pid!;
  endLeftOver(place);
  await vi.waitFor(() => { expect(ours.signalCode).toBe('SIGKILL'); }, { timeout: 5000 });
  expect([other.exitCode, other.signalCode, place.tunnelRuns]).toEqual([null, null, null]);
});
it('a program that is gone stops nothing', async () => {
  const { place, keeper, notes } = world('');
  place.openWay({ host: 'app.example.com', id: ID, name: 'n', program: join(place.folder, 'not there'), port: 4343 }, '');
  await vi.waitFor(() => { keeper.look(DOOR); expect(notes.length).toBeGreaterThan(0); }, { timeout: 5000, interval: 50 });
  expect(keeper.state).toBe('trying');
});
