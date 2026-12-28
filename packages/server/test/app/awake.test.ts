import { afterEach, expect, test } from 'vitest';
import { Awake, commandFor } from '../../src/app/awake.ts';
import type { AwakeCommand } from '../../src/app/awake.ts';

const node = (code: string): AwakeCommand => ({ file: process.execPath, args: ['-e', code] });
const agrees = node("console.log('awake'); process.stdin.on('end', () => process.exit(0)).resume()");
const open: Awake[] = [];
afterEach(() => { for (const one of open.splice(0)) one.close(); });
function awake(wanted: { now: boolean }, command: AwakeCommand | null): Awake {
  const made = new Awake(() => wanted.now, command);
  open.push(made);
  return made;
}
async function until(one: Awake, state: Awake['state'], ms = 15_000): Promise<void> {
  const end = Date.now() + ms;
  while (one.state !== state) {
    if (Date.now() > end) throw new Error(`Still ${one.state}`);
    await new Promise((done) => { setTimeout(done, 20); });
  }
}

test('starts nothing until it is wanted, and says "on" only once the system has agreed', async () => {
  const wanted = { now: false };
  const one = awake(wanted, agrees);
  one.refresh();
  expect(one.state).toBe('off');
  wanted.now = true;
  one.refresh();
  expect(one.state).toBe('asked');
  await until(one, 'on');
  one.refresh();
  expect(one.state).toBe('on');
  wanted.now = false;
  one.refresh();
  expect(one.state).toBe('off');
});
test('says so when the system refuses or has no such program, and tries again', async () => {
  const command = { ...node('process.exit(1)') };
  const one = awake({ now: true }, command);
  one.refresh();
  await until(one, 'notPossible');
  Object.assign(command, agrees);
  one.refresh();
  await until(one, 'on');
  const none = awake({ now: true }, { file: 'no-such-program-here', args: [] });
  none.refresh();
  await until(none, 'notPossible');
  const other = awake({ now: true }, null);
  other.refresh();
  expect(other.state).toBe('notPossible');
});
test.runIf(process.platform === 'win32')('Windows agrees, and gives back what was asked for', async () => {
  const one = awake({ now: true }, commandFor('win32'));
  one.refresh();
  await until(one, 'on', 40_000);
}, 45_000);
