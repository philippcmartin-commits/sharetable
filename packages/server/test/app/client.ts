import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import { passwordHasher } from '../../src/accounts/index.ts';
import { start } from '../../src/app/start.ts';
import type { Running, StartOptions } from '../../src/app/start.ts';
import type { Addresses } from '../../src/moving/airtable/api.ts';
import type { UpdateAddresses } from '../../src/updates/updates.ts';
import { CHEAP, PASSWORD } from '../accounts/world.ts';

const ends: (() => Promise<unknown> | void)[] = [];
/** Last opened, first closed: a folder can only go once its server has stopped. */
afterAll(async () => { for (const end of ends.reverse()) await end(); });

/** No test may ever ask the real one. The list of hosts is empty, so every request ends before a name is looked up. */
export const NO_AIRTABLE: Addresses = { api: 'https://nowhere.invalid/v0', mcp: 'https://nowhere.invalid/mcp', loginHosts: [], web: { hosts: [] } };
export const NO_GITHUB: UpdateAddresses = { api: 'https://nowhere.invalid', files: 'https://nowhere.invalid', web: { hosts: [] } };

export function dataFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'toastable-app-'));
  ends.push(() => { rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); });
  return folder;
}
/** The key as plain text, because PowerShell takes about a second for each data folder. `keyFile.test.ts` has the real protection. */
export async function startIn(data: string, more: Partial<StartOptions> = {}): Promise<Running> {
  const running = await start({ data, port: 0, passwords: passwordHasher(CHEAP), key: { protection: null }, airtable: NO_AIRTABLE, updates: { addresses: NO_GITHUB }, ...more });
  let stopped: Promise<void> | null = null;
  const stop = (): Promise<void> => (stopped ??= running.stop());
  ends.push(stop);
  return { ...running, stop };
}

export interface Reply { status: number; code: string | undefined; body: any }
/** A browser: keeps its cookies and sends the CSRF token. */
export function browser(url: string) {
  const cookies = new Map<string, string>();
  let csrf = '';
  const cookie = (): string => [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  return {
    cookie,
    async send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> {
      const isFile = body instanceof FormData;
      const answer = await fetch(`${url}/api/v1${path}`, {
        method, body: body === undefined ? null : isFile ? body : JSON.stringify(body),
        headers: { origin: url, 'x-csrf-token': csrf, cookie: cookie(), ...(body === undefined || isFile ? {} : { 'content-type': 'application/json' }), ...headers },
      });
      for (const line of answer.headers.getSetCookie()) {
        const [pair = ''] = line.split(';');
        cookies.set(pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1));
      }
      const text = await answer.text();
      const parsed = text ? JSON.parse(text) : undefined;
      if (parsed?.csrfToken) csrf = parsed.csrfToken;
      return { status: answer.status, code: parsed?.error?.code, body: parsed };
    },
  };
}
export type Browser = ReturnType<typeof browser>;
export const ADMIN = { email: 'ada@example.com', name: 'Ada', password: PASSWORD };

/** The first admin with a workspace and a base. */
export async function firstAdmin(running: Pick<Running, 'url' | 'setupCode'>): Promise<{ ada: Browser; workspaceId: string; baseId: string }> {
  const ada = browser(running.url);
  await ada.send('POST', '/setup', { code: running.setupCode, ...ADMIN });
  const workspaceId = (await ada.send('POST', '/workspaces', { name: 'Studio' })).body.id;
  const baseId = (await ada.send('POST', `/workspaces/${workspaceId}/bases`, { name: 'Work', timeZone: 'Europe/Berlin' })).body.id;
  return { ada, workspaceId, baseId };
}
