import { afterAll, afterEach } from 'vitest';
import type { BaserowLook, MoveState } from '@sharetable/shared';
import type { Browser } from '../../app/client.ts';
import { firstAdmin, startIn, dataFolder } from '../../app/client.ts';
import { wizard } from '../files/importing.ts';
import { quickClock } from '../web/client.ts';
import { ACCOUNT, TOKEN, inventedBaserow } from './invented.ts';
import type { Invented, InventedServer } from './invented.ts';

export const BY_TOKEN = { kind: 'token', token: TOKEN } as const;
export const SIGNED_IN = { kind: 'password', ...ACCOUNT } as const;

/** One ShareTable for the whole file, whose waiting takes no time. */
export async function place(options: Parameters<typeof startIn>[1] = {}) {
  const data = dataFolder();
  const running = await startIn(data, { reading: { clock: quickClock() }, ...options });
  const { ada, workspaceId } = await firstAdmin(running);
  const servers: InventedServer[] = [];
  const stopAll = async (): Promise<void> => { for (const server of servers.splice(0)) await server.stop(); };
  afterEach(stopAll);
  afterAll(stopAll);
  const steps = wizard(ada, workspaceId);
  const allow = (hosts: { host: string; port: number }[]) => ada.send('PUT', '/settings/import-addresses', { addresses: hosts });
  return {
    data, running, ada, workspaceId, steps, allow,
    /** An invented server that may be read. */
    async baserow(invented: Invented | ((url: string) => Invented)): Promise<InventedServer> {
      let known: Invented | null = null;
      const server = await inventedBaserow(new Proxy({} as Invented, { get: (_, key) => (known as unknown as Record<string | symbol, unknown>)[key] }));
      known = typeof invented === 'function' ? invented(server.url) : invented;
      servers.push(server);
      const reply = await allow([{ host: '127.0.0.1', port: server.port }]);
      if (reply.status !== 200) throw new Error(JSON.stringify(reply.body));
      return server;
    },
    look: (body: object, by: Browser = ada): Promise<{ status: number; code: string | undefined; body: BaserowLook & { error: { message: string; path?: string[] } } }> => by.send('POST', `/workspaces/${workspaceId}/baserow/look`, body),
    async start(body: object): Promise<MoveState> { return steps.over((await steps.must('POST', `/workspaces/${workspaceId}/baserow/start`, { databaseId: 50, ...body }) as MoveState).id); },
  };
}
