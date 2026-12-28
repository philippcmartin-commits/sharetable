import { once } from 'node:events';
import { createServer, request } from 'node:http';
import type { IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach } from 'vitest';
import { firstAdmin } from '../app/client.ts';
import { ask, set, world } from '../network/world.ts';

export const SITE = 'https://tables.example.com';
export const HOST = 'tables.example.com';
const ends: (() => void)[] = [];
afterEach(() => { for (const end of ends.splice(0)) end(); });

/** A program in front of `port`, as nginx is set up in docs/guides/on-a-server.md. `visitor`: who it sees at the other end, because here everybody is 127.0.0.1. */
export async function proxyTo(port: number, visitor: (headers: IncomingHttpHeaders) => string): Promise<number> {
  const server = createServer((from, to) => {
    const before = from.headers['x-forwarded-for'];
    const headers = { ...from.headers, 'x-forwarded-proto': 'https', 'x-forwarded-for': [...(before ? [before] : []), visitor(from.headers)].join(', ') };
    from.pipe(request({ host: '127.0.0.1', port, method: from.method, path: from.url, headers, agent: false }, (answer) => {
      to.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(to);
    }).on('error', () => { to.destroy(); }));
  });
  server.on('upgrade', (from, socket) => {
    const onward = request({ host: '127.0.0.1', port, path: from.url, headers: { ...from.headers, 'x-forwarded-proto': 'https', 'x-forwarded-for': visitor(from.headers) } });
    onward.on('upgrade', (answer, other) => {
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${Object.entries(answer.headers).map(([name, value]) => `${name}: ${String(value)}`).join('\r\n')}\r\n\r\n`);
      other.pipe(socket).on('error', () => {});
      socket.pipe(other).on('error', () => {});
    }).on('response', (answer) => { socket.end(`HTTP/1.1 ${answer.statusCode} No\r\n\r\n`); }).on('error', () => { socket.destroy(); }).end();
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  ends.push(() => { server.closeAllConnections(); server.close(); });
  return (server.address() as AddressInfo).port;
}
/** The whole server with its door for a program in front. */
export async function behindProxy(before: string | null = null) {
  const { running, port } = await world();
  const { ada } = await firstAdmin(running);
  await set(ada, { kind: 'proxy', port, address: SITE, from: null, before }, (answer) => answer.addresses.length > 0);
  return { running, ada, port };
}
/** `visitor`: the address of whoever asks. Only our own programs read this header. */
export const visit = (port: number, visitor: string, path: string, more: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) =>
  ask({ port, host: HOST, plain: true, path, ...more, headers: { origin: SITE, 'x-test-visitor': visitor, ...more.headers } });
