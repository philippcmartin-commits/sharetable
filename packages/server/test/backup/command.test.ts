import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { expect, it } from 'vitest';
import { terminal } from '../../src/app/screen.ts';
import { ADMIN, browser, dataFolder, startIn } from '../app/client.ts';
import { BACKUP_PASSWORD, original } from './original.ts';
import { folder } from './shelves.ts';

const MAIN = join(import.meta.dirname, '../../src/app/main.ts');
/** The real command. Its answers come from another program, one in each line. */
async function command(args: string[], answers: string[]): Promise<{ text: string; code: number | null }> {
  const { SHARETABLE_KEY_FILE: _, ...env } = process.env;
  const child = spawn(process.execPath, [MAIN, ...args], { stdio: ['pipe', 'pipe', 'pipe'], env });
  let text = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (part: Buffer) => { text += part.toString(); });
  child.stdin.end(`${answers.join('\n')}\n`);
  await once(child, 'close');
  return { text, code: child.exitCode };
}

it('restores with the real command and the real protection of the key, and the server starts with it', async () => {
  const o = await original();
  await o.set({ folders: [o.target], password: BACKUP_PASSWORD });
  await o.take();
  const data = join(folder(), 'new');
  const none = await command(['restore', '--data', data], []);
  expect(none.code).not.toBe(0);
  expect(none.text).toContain('--from <folder>');
  const wrong = await command(['restore', '--from', o.target, '--data', data], ['1', 'x', 'y', 'z']);
  expect(wrong.code).not.toBe(0);
  expect(wrong.text).toContain('This password is wrong. Nothing was changed.');
  expect(existsSync(data)).toBe(false);
  const right = await command(['restore', '--from', o.target, '--data', data], ['1', BACKUP_PASSWORD]);
  expect(right.text).toContain('Everyone has to sign in again');
  expect(right.text).not.toContain(BACKUP_PASSWORD);
  expect(right.code).toBe(0);
  // Without `key`: closed for this computer, as a real server reads it.
  const running = await startIn(data, { clock: () => o.clock.ms, key: {} });
  expect(running.parts.accounts.encryptionKey.equals(o.running.parts.accounts.encryptionKey)).toBe(true);
  expect((await browser(running.url).send('POST', '/session', { email: ADMIN.email, password: ADMIN.password })).status).toBe(200);
  // Three programs and Windows itself, which is slow beside many other tests.
}, 120_000);
it('a password is never taken as an argument', async () => {
  const { code, text } = await command(['restore', '--from', dataFolder(), '--data', join(dataFolder(), 'x'), '--password', BACKUP_PASSWORD], []);
  expect(code).not.toBe(0);
  expect(text).not.toContain('Restored');
});

it('what is typed for a password is not shown, and Ctrl+C ends it', async () => {
  const modes: boolean[] = [];
  const stdin = Object.assign(new PassThrough(), { isTTY: true, setRawMode(isRaw: boolean) { modes.push(isRaw); } });
  const stdout = new PassThrough();
  let shown = '';
  stdout.on('data', (part: Buffer) => { shown += part.toString(); });
  const screen = terminal({ stdin, stdout } as unknown as NodeJS.Process);
  const typed = screen.askHidden('Password:');
  const first = Buffer.from('Grü');
  stdin.write(first.subarray(0, 3));
  stdin.write(first.subarray(3));
  stdin.write('nx\u007fe');
  stdin.write(' Wörter\r');
  expect(await typed).toBe('Grüne Wörter');
  const stopped = screen.askHidden('Password:');
  stdin.write('abc\u0003');
  await expect(stopped).rejects.toThrow('Nothing was changed');
  expect(modes).toEqual([true, false, true, false]);
  expect(shown).toBe('Password: \nPassword: \n');
});
