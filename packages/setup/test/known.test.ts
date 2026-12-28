import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Known, usualAppFolder } from '../src/app/known.ts';
import type { KnownServer } from '../src/app/known.ts';
import { folder } from './world.ts';

const server = (origin: string, more: Partial<KnownServer> = {}): KnownServer => ({ origin, others: [], authority: null, ...more });

it('remembers servers, the newest first and each once', () => {
  const known = new Known(join(folder(), 'app'));
  expect([known.servers, known.language, known.use, known.browser]).toEqual([[], null, null, null]);
  known.add(server('https://a.local:4343', { authority: 'A' }));
  known.add(server('https://b.local'));
  known.language = 'de';
  known.browser = 'firefox';
  // The same computer at another address.
  known.add(server('https://192.168.1.5:4343', { authority: 'A', others: ['https://a.local:4343'] }));
  const again = new Known(known.folder);
  expect(again.servers.map(({ origin }) => origin)).toEqual(['https://192.168.1.5:4343', 'https://b.local']);
  expect([again.language, again.browser]).toEqual(['de', 'firefox']);
  again.remove('https://b.local');
  expect(known.servers).toHaveLength(1);
  expect(readdirSync(known.folder)).toEqual(['app.json']);
});
it('takes nothing from its file that it would not have written', () => {
  const known = new Known(folder());
  const keep = (what: unknown): void => { writeFileSync(join(known.folder, 'app.json'), typeof what === 'string' ? what : JSON.stringify(what)); };
  const bad = ['http://a.local', 'https://a.local/path', 'file:///C:/x.exe', 'javascript:alert(1)', 'https://me@a.local', 'https://A.local', 7, null];
  keep({ language: 'xx', use: 'everybody', browser: 'C:\\x.exe', servers: [...bad.map((origin) => ({ origin, others: [], authority: null })), { origin: 'https://b.local', others: ['file:///x'], authority: null }, { origin: 'https://b.local' }, null, 'x', server('https://good.local')] });
  expect([known.servers.map(({ origin }) => origin), known.language, known.use, known.browser]).toEqual([['https://good.local'], null, null, null]);
  for (const text of ['', '{', 'null', '[]', '7', '{"servers":{}}']) { keep(text); expect([text, known.servers]).toEqual([text, []]); }
  known.add(server('https://a.local'));
  expect(JSON.parse(readFileSync(join(known.folder, 'app.json'), 'utf8'))).toMatchObject({ servers: [{ origin: 'https://a.local' }] });
});
it('lies in a folder of its own, not in that of the program or of the tables', () => {
  const env = { LOCALAPPDATA: 'L' };
  expect(usualAppFolder('win32', env)).toBe(join('L', 'ShareTable app'));
  expect(existsSync(usualAppFolder('win32', { LOCALAPPDATA: join(folder(), 'x') }))).toBe(false);
});
