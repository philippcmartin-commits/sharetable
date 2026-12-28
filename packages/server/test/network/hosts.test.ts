import type { NetworkInterfaceInfo } from 'node:os';
import { expect, test } from 'vitest';
import { hostsNow } from '../../src/network/hosts.ts';

const at = (address: string, more: Partial<NetworkInterfaceInfo> = {}): NetworkInterfaceInfo => ({ address, family: 'IPv4', internal: false, netmask: '', mac: '', cidr: null, ...more }) as NetworkInterfaceInfo;

test('names people can type and addresses that stay in the network', () => {
  const networks = { wifi: [at('192.168.1.5'), at('fe80::1', { family: 'IPv6' })], work: [at('172.20.0.4'), at('10.8.0.2')], outside: [at('203.0.113.4'), at('172.32.0.1'), at('100.128.0.1')], private: [at('100.100.2.3')], self: [at('127.0.0.1', { internal: true })] };
  expect(hostsNow('Studio-PC', networks)).toEqual({ names: ['studio-pc', 'studio-pc.local', 'localhost'], addresses: ['192.168.1.5', '10.8.0.2', '172.20.0.4', '100.100.2.3'] });
  // The certificate may speak for everything that ends like one of these names, so none may be an ending on the internet.
  for (const ending of ['ada', 'com', 'studio', 'xn--p1ai']) expect(hostsNow(ending, {}).names).toEqual([`${ending}.local`, 'localhost']);
  expect(hostsNow('Ada-2.local', {}).names).toEqual(['ada-2', 'ada-2.local', 'localhost']);
  for (const odd of ['Zoës-PC', 'a b', '-x', 'localhost', '', 'x'.repeat(64)]) expect(hostsNow(odd, {}).names).toEqual(['localhost']);
});
