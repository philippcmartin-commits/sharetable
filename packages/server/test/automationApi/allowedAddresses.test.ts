import { expect, it } from 'vitest';
import { allowedAddresses } from '../../src/data/automations/allowedAddresses.ts';
import { office, refused } from './office.ts';

/** Ada manages the settings, Ben owns the base without that, Cleo manages settings and has no role in the base. */
async function network() {
  const o = await office();
  await o.person('ben', 'owner');
  const cleo = await o.person('cleo', null);
  await o.must('ada', 'PUT', '/installation-permissions', { principal: { type: 'user', id: cleo }, permission: 'settings.manage' });
  await o.signIn('cleo');
  const path = `${o.inBase}/allowed-addresses`;
  return { o, path, set: (addresses: unknown, who = 'ada') => o.send(who, 'PUT', path, { addresses }) };
}

it('only who manages the settings changes them, and who writes scripts sees them', async () => {
  const { o, path, set } = await network();
  await o.person('dana', 'creator', { builds: true });
  await refused(set([{ host: 'nas.example', port: 80 }], 'ben'), 'notAllowed');
  expect((await set([{ host: 'printer', port: 9100 }, { host: '192.168.0.10', port: 443 }], 'cleo')).body).toEqual({ addresses: [{ host: '192.168.0.10', port: 443 }, { host: 'printer', port: 9100 }] });
  for (const who of ['ada', 'ben', 'cleo']) expect((await o.must(who, 'GET', path)).addresses, who).toHaveLength(2);
  await refused(o.send('dana', 'GET', path), 'notAllowed');
  expect(allowedAddresses(o.db, o.base as `app${string}`)).toEqual([{ host: '192.168.0.10', port: 443 }, { host: 'printer', port: 9100 }]);
  // The list belongs to this base alone, and a base that is not there has none.
  const other = (await o.must('ada', 'POST', `/workspaces/${o.workspaceId}/bases`, { name: 'Elsewhere', timeZone: 'UTC' })).id;
  expect(await o.must('cleo', 'GET', `/bases/${other}/allowed-addresses`)).toEqual({ addresses: [] });
  await o.must('ada', 'DELETE', `/bases/${other}`);
  for (const [method, body] of [['GET', undefined], ['PUT', { addresses: [] }]] as const) await refused(o.send('cleo', method, `/bases/${other}/allowed-addresses`, body), 'notFound');
  o.clock.ms += 11 * 60_000;
  await refused(set([]), 'passwordNeeded');
  expect((await o.must('ada', 'GET', path)).addresses).toHaveLength(2);
});

it('the audit log has what was there before and after', async () => {
  const { o, set } = await network();
  await set([{ host: '192.168.0.10', port: 443 }]);
  await set([{ host: 'fd00::1', port: 80 }, { host: 'printer', port: 9100 }]);
  const entries = o.db.prepare("SELECT target_id, details FROM audit_log WHERE action = 'setAllowedAddresses' ORDER BY seq").all().map((row) => [row['target_id'], JSON.parse(String(row['details']))]);
  expect(entries).toEqual([
    [o.base, { before: [], after: ['192.168.0.10:443'], result: 'done' }],
    [o.base, { before: ['192.168.0.10:443'], after: ['[fd00::1]:80', 'printer:9100'], result: 'done' }],
  ]);
});

it('each host has one way to be written, and whatever is not a single host is refused', async () => {
  const { o, path, set } = await network();
  const same = [['NAS.Example.', 'nas.example'], ['[FD00:0:0::1]', 'fd00::1'], ['::ffff:192.168.0.1', '::ffff:c0a8:1'], ['büro.example', 'xn--bro-hoa.example'], ['my_nas', 'my_nas'], ['10.0.0.7', '10.0.0.7'], ['localhost', 'localhost']];
  for (const [given, host] of same) expect((await set([{ host: given, port: 1 }])).body, given).toEqual({ addresses: [{ host, port: 1 }] });
  expect((await set([{ host: 'NAS', port: 80 }, { host: 'nas', port: 80 }, { host: 'nas', port: 81 }])).body.addresses).toHaveLength(2);
  const wrong = ['*', '*.example', 'http://nas', 'nas/path', 'nas:80', 'user@nas', 'nas?x', 'nas#x', 'a b', 'nas\\x', '127.1', '0x7f.0.0.1', '2130706433', '0177.0.0.1', '１２７.0.0.1', '192.168.0.0/16', '192.168.0.300', 'fe80::1%eth0', '-nas', 'a..b', '%6eas', '[]', '.'];
  for (const host of wrong) await refused(set([{ host, port: 80 }]), 'invalidValue');
  for (const one of [{ host: '', port: 80 }, { host: 'nas', port: 0 }, { host: 'nas', port: 65_536 }, { host: 'nas', port: 1.5 }, { host: 'nas' }, { host: 'n'.repeat(256), port: 80 }]) await refused(set([one]), 'invalidRequest');
  const many = (count: number) => Array.from({ length: count }, (_, index) => ({ host: `nas-${index}`, port: 80 }));
  await refused(set(many(51)), 'invalidRequest');
  // One that is wrong changes nothing.
  await refused(set([{ host: 'fine', port: 80 }, { host: '*', port: 80 }]), 'invalidValue');
  expect((await o.must('ada', 'GET', path)).addresses).toHaveLength(2);
  expect((await set(many(50))).body.addresses).toHaveLength(50);
});
