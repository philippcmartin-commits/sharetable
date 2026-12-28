import type { ServerResponse } from 'node:http';
import { WebClient } from '../../../src/moving/web/client.ts';
import type { WebOptions } from '../../../src/moving/web/client.ts';
import type { Clock } from '../../../src/moving/web/turns.ts';

/** Time that passes at once. `waits`: how long somebody waited, one after the other. */
export function quickClock(): Clock & { waits: number[] } {
  let now = 0;
  const waits: number[] = [];
  return { waits, now: () => now, wait: async (ms, signal) => { signal.throwIfAborted(); waits.push(Math.round(ms)); now += ms; await new Promise((resolve) => { setImmediate(resolve); }); signal.throwIfAborted(); } };
}
/** A client that may only ask these ports of this computer. No name is ever looked up. */
export function clientFor(ports: readonly number[], more: Partial<WebOptions> = {}): WebClient {
  return new WebClient({
    hosts: ports.map((port) => `127.0.0.1:${port}`), allowed: ports.map((port) => ({ host: '127.0.0.1', port })), perSecond: 1000, signal: new AbortController().signal,
    resolve: () => Promise.reject(new Error('No name is looked up in a test')), clock: quickClock(), ...more,
  });
}
export const sendJson = (response: ServerResponse, value: unknown, status = 200, headers: Record<string, string> = {}): void => { response.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(value)); };
