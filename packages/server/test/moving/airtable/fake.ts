import { afterAll } from 'vitest';
import { inventedAirtable } from './invented.ts';
import type { FakeAirtable } from './invented.ts';

export { TOKEN } from './invented.ts';
export type { Asked, FakeAirtable, FakeBase, FakeRecord, FakeTable } from './invented.ts';

const servers: FakeAirtable[] = [];
afterAll(async () => { for (const server of servers) await server.stop(); });
/** The same as in `invented.ts`, and it ends with the tests of this file. */
export async function fakeAirtable(...how: Parameters<typeof inventedAirtable>): Promise<FakeAirtable> {
  const server = await inventedAirtable(...how);
  servers.push(server);
  return server;
}
