import { once } from 'node:events';
import { createServer, request as plainRequest } from 'node:http';
import { request as secureRequest } from 'node:https';
import type { AddressInfo } from 'node:net';
import { expect } from 'vitest';
import type { NetworkAnswer, NetworkInput } from '@sharetable/shared';
import { PASSWORD } from '../accounts/world.ts';
import { ADMIN, dataFolder, startIn } from '../app/client.ts';
import type { Browser } from '../app/client.ts';

async function freePort(): Promise<number> {
  const server = createServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  await once(server, 'close');
  return port;
}
/** Listens on this computer only, whatever the settings say. */
export async function world(data = dataFolder(), more: Parameters<typeof startIn>[1] = {}) {
  const hosts = { names: ['studio-pc', 'studio-pc.local', 'localhost'], addresses: ['192.168.7.7'] };
  const running = await startIn(data, { network: { everywhere: '127.0.0.1', hosts: () => hosts }, ...more });
  return { data, hosts, running, port: await freePort() };
}
export async function until<T>(look: () => T | Promise<T>, right: (value: T) => boolean): Promise<T> {
  for (let tries = 0; ; tries += 1) {
    const value = await look();
    if (right(value)) return value;
    if (tries > 100) throw new Error(`Still ${JSON.stringify(value)}`);
    await new Promise((done) => { setTimeout(done, 50); });
  }
}
export async function set(ada: Browser, input: NetworkInput | { kind: 'certificate'; port: number }, right: (answer: NetworkAnswer) => boolean): Promise<NetworkAnswer> {
  const reply = await ada.send('PUT', '/network', input);
  expect(reply.status).toBe(200);
  return until(async () => (await ada.send('GET', '/network')).body as NetworkAnswer, right);
}
interface Asked { port: number; host: string; ca?: string; method?: string; path?: string; body?: unknown; headers?: Record<string, string>; plain?: boolean }
interface Told { status: number; headers: Record<string, string | string[] | undefined>; text: string; problem?: string }
export function ask({ port, host, ca, method = 'GET', path = '/api/v1/session', body, headers = {}, plain = false }: Asked): Promise<Told> {
  return new Promise((resolve) => {
    const options = { host: '127.0.0.1', port, method, path, agent: false as const, headers: { host, ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers } };
    const name = host.split(':')[0] ?? '';
    const request = plain ? plainRequest(options) : secureRequest({ ...options, ...(ca ? { ca } : {}), ...(/^[\d.]+$/.test(name) ? {} : { servername: name }) });
    request.on('response', (response) => {
      let text = '';
      response.on('data', (part) => { text += part; }).on('end', () => { resolve({ status: response.statusCode ?? 0, headers: response.headers, text }); });
    }).on('error', (error) => { resolve({ status: 0, headers: {}, text: '', problem: (error as { code?: string }).code ?? error.message }); });
    request.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
export const signIn = (port: number, host: string, more: Partial<Asked>, origin = `https://${host}`): Promise<Told> =>
  ask({ port, host, method: 'POST', path: '/api/v1/session', body: { email: ADMIN.email, password: PASSWORD }, headers: { origin }, ...more });
