import { X509Certificate } from 'node:crypto';
import { expect, test } from 'vitest';
import type { NetworkAnswer } from '@sharetable/shared';
import { NetworkDoor } from '../../src/network/door.ts';
import { setNetwork } from '../../src/network/settings.ts';
import { DAY, MINUTE, withAdmin } from '../accounts/world.ts';

const names = ['studio-pc', 'localhost'];
/** A door that opens nothing and remembers which certificates it was given. */
async function start() {
  const w = await withAdmin();
  const used: string[] = [];
  const context = { store: w, accounts: w.accounts };
  const door = new NetworkDoor({
    ...context, hosts: () => ({ names, addresses: [] }), onError: (error) => { throw error; },
    open: async (options) => { if (options.kind === 'certificate') used.push(options.certificate.cert); return { useCertificate: ({ cert }) => { used.push(cert); }, close: async () => {} }; },
  });
  return {
    door, used, wait: w.wait, now: () => w.accounts.clock().getTime(), startsAt: (at: number) => new X509Certificate(used[at] ?? '').validFromDate.getTime(),
    async open(newAuthority = false) { setNetwork(context, w.admin.caller, { kind: 'certificate', port: 4343, newAuthority }, names); await door.refresh(); },
  };
}

test('a certificate made while the clock was ahead is made again when it is right', async () => {
  const w = await start();
  await w.open();
  w.wait(150 * DAY);
  await w.door.refresh();
  expect(w.used).toHaveLength(2);
  w.wait(-150 * DAY);
  await w.door.refresh();
  expect([w.used.length, w.startsAt(1) > w.now(), w.startsAt(2) < w.now()]).toEqual([3, true, true]);
  // Some minutes back are nothing special.
  w.wait(-5 * MINUTE);
  await w.door.refresh();
  expect(w.used).toHaveLength(3);
  await w.door.close();
});

test('an authority that does not count today is said, however the clock was wrong, and a new one puts it right', async () => {
  const w = await start();
  const said = (): NetworkAnswer['problem'] => w.door.answer.problem;
  w.wait(2 * DAY);
  await w.open();
  expect(said()).toBeNull();
  w.wait(-2 * DAY);
  await w.door.refresh();
  expect(said()).toBe('notValid');
  await w.open(true);
  expect(said()).toBeNull();
  w.wait(3651 * DAY);
  await w.door.refresh();
  expect(said()).toBe('notValid');
  await w.door.close();
});
