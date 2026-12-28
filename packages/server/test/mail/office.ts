import type { Id } from '@sharetable/shared';
import { ADMIN, browser, dataFolder, firstAdmin, startIn } from '../app/client.ts';
import type { Browser } from '../app/client.ts';
import type { StartOptions } from '../../src/app/start.ts';
import { PASSWORD } from '../accounts/world.ts';
import type { FakeOptions } from './fakeServer.ts';
import { fakeServer } from './fakeServer.ts';

export const MINUTE = 60_000;
/** The whole server with a mail server of our own: Ada is the admin and writes, Ben gets the mails. The clock only moves when a test moves it. */
export async function office(more: { fake?: FakeOptions; start?: Partial<StartOptions>; at?: string } = {}) {
  const fake = await fakeServer(more.fake);
  const clock = { ms: Date.parse(more.at ?? '2026-12-25T10:00:00.000Z') };
  const folder = dataFolder();
  const options = { clock: () => clock.ms, serverZone: 'UTC', ...more.start };
  const running = await startIn(folder, options);
  const { ada, baseId } = await firstAdmin(running);
  const must = async (who: Browser, method: string, path: string, body?: unknown) => {
    const reply = await who.send(method, path, body);
    if (reply.status >= 300) throw new Error(`${method} ${path}: ${reply.status} ${JSON.stringify(reply.body)}`);
    return reply.body;
  };
  const adaId = (await must(ada, 'GET', '/session')).user.id as Id<'user'>;
  const { secret } = await must(ada, 'POST', '/users/invites', { email: 'ben@example.com' });
  const ben = browser(running.url);
  await must(ben, 'POST', '/invites/accept', { secret, name: 'Ben', password: PASSWORD });
  const benId = (await must(ben, 'GET', '/session')).user.id as Id<'user'>;
  const { id: grantId } = await must(ada, 'PUT', `/bases/${baseId}/access`, { principal: { type: 'user', id: benId }, scope: { level: 'base', id: baseId }, role: 'editor' });
  // Other rights end every session of the person.
  const signInBen = () => must(ben, 'POST', '/session', { email: 'ben@example.com', password: PASSWORD });
  await signInBen();
  const table = await must(ada, 'POST', `/bases/${baseId}/tables`, { name: 'Tasks', fields: [{ name: 'Name', type: 'text', options: {} }, { name: 'Lead', type: 'singleUser', options: {} }] });
  const [name, lead] = table.fieldIds as [string, string];
  const records = `/bases/${baseId}/tables/${table.id}/records`;
  const record = async (text: string): Promise<string> => (await must(ada, 'POST', records, { records: [{ fields: { [name]: text } }] })).records[0].id;
  const house = await record('House');
  const server = { host: '127.0.0.1', port: fake.port, encryption: 'none', user: 'sender', password: 'invented-Words-17', sender: { address: 'tables@example.com', name: 'Tables' } };
  return {
    fake, clock, folder, options, running, ada, adaId, ben, benId, /** What lets Ben into the base. */ grantId: grantId as string, baseId, tableId: table.id as string, records, record, house, fields: { name, lead }, server, must,
    /** An admin has to enter the password again now and then. */ async signIn() { await must(ada, 'POST', '/session', { email: ADMIN.email, password: ADMIN.password }); await signInBen(); },
    turnOn: (change: object = {}) => must(ada, 'PUT', '/mail-server', { ...server, ...change }),
    choose: (choice: object) => must(ben, 'PATCH', '/me/notifications', choice),
    say: async (text: string, on = house) => (await must(ada, 'POST', `${records}/${on}/comments`, { text })).id as string,
    round: () => running.parts.post.round(),
    log: async () => (await must(ada, 'GET', '/mail-server/log')).entries as { state: string; kind: string; tries: number; problem: string | null; code: number | null; nextTryAt: string | null; to: { name: string } }[],
    pass(ms: number) { clock.ms += ms; },
  };
}
