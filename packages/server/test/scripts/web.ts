import { createServer } from 'node:http';
import type { IncomingMessage, RequestListener, Server, ServerResponse } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { DEFAULT_SCRIPT_LIMITS } from '@sharetable/shared';
import type { ScriptCalls } from '@sharetable/shared';
import { afterEach } from 'vitest';
import { fetcher } from '../../src/automation/scripts/fetch/fetch.ts';
import type { FetchOptions } from '../../src/automation/scripts/fetch/fetch.ts';
import type { FileFolder } from '../../src/data/files/folder.ts';
import { gate, world } from '../records/fixture.ts';

const open: Server[] = [];
afterEach(async () => { await Promise.all(open.splice(0).map((server) => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }))); });

export interface Seen { method: string; path: string; headers: IncomingMessage['headers']; body: string }
/** An invented web server on this computer. It notes what it gets. */
export async function web(answer: (request: Seen, response: ServerResponse) => void, certificate?: { cert: string; key: string }): Promise<{ port: number; url: string; seen: Seen[]; connections(): number }> {
  const seen: Seen[] = [];
  let connections = 0;
  const listener: RequestListener = (request, response) => {
    const parts: Buffer[] = [];
    request.on('data', (part: Buffer) => { parts.push(part); }).on('end', () => {
      const one = { method: request.method ?? '', path: request.url ?? '', headers: request.headers, body: Buffer.concat(parts).toString() };
      seen.push(one);
      answer(one, response);
    });
  };
  const server = certificate ? createSecureServer(certificate, listener) : createServer(listener);
  server.on('connection', () => { connections += 1; });
  server.on('tlsClientError', () => undefined);
  open.push(server);
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const { port } = server.address() as AddressInfo;
  return { port, url: `http://127.0.0.1:${port}`, seen, connections: () => connections };
}

type Ask = ScriptCalls['fetch']['ask'];
/** `fetch` of one script that may reach these ports of this computer, and no other. */
export function fetchTo(ports: number[], more: Partial<FetchOptions> = {}) {
  const w = world();
  const fetch = fetcher({
    baseId: 'app1',    store: w.store, files: undefined as unknown as FileFolder, gate: gate(), address: 'http://localhost:4300', limits: DEFAULT_SCRIPT_LIMITS,
    allowed: ports.map((port) => ({ host: '127.0.0.1', port })), resolve: () => Promise.reject(new Error('No name is looked up in a test')), ...more,
  });
  return async (url: string, ask: Partial<Omit<Ask, 'url'>> & { body?: string } = {}, signal = new AbortController().signal) => {
    const { body, ...rest } = ask;
    const answer = await fetch({ url, method: 'GET', headers: [], bodyBase64: body === undefined ? null : Buffer.from(body).toString('base64'), redirect: 'follow', ...rest }, signal);
    return { ...answer, text: Buffer.from(answer.bodyBase64, 'base64').toString() };
  };
}
