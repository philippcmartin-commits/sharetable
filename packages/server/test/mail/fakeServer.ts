import { afterEach } from 'vitest';
import { inventedMailServer } from './inventedServer.ts';
import type { FakeOptions } from './inventedServer.ts';

export { decodeWords } from './inventedServer.ts';
export type { FakeOptions, Taken } from './inventedServer.ts';

const stops = new Set<() => Promise<void>>();
afterEach(async () => { for (const stop of stops) await stop(); stops.clear(); });
/** Stops by itself after the test. */
export async function fakeServer(options: FakeOptions = {}) {
  const server = await inventedMailServer(options);
  stops.add(server.stop);
  return server;
}
