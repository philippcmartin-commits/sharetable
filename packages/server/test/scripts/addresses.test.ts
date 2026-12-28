import { networkInterfaces } from 'node:os';
import { describe, expect, it } from 'vitest';
import { isPublic } from '../../src/outgoing/addresses.ts';
import { addressIn, destinationOf } from '../../src/outgoing/destination.ts';

const never = new AbortController().signal;
const none = () => Promise.reject(new Error('Nobody may look this up'));
const goTo = (url: string, { allowed = [], addresses }: { allowed?: { host: string; port: number }[]; addresses?: string[] } = {}) =>
  destinationOf(addressIn(url, 'http://localhost:4300'), { allowed, baseId: 'app1', resolve: addresses ? () => Promise.resolve(addresses) : none }, never);
const REFUSED = /is this computer, in the local network, or another special address/;

describe('special addresses', () => {
  it.each([
    '0.0.0.0', '0.1.2.3', '10.0.0.1', '10.255.255.255', '100.64.0.1', '100.127.255.255', '127.0.0.1', '127.255.255.254', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.0.0.1', '192.0.2.1', '192.88.99.1',
    '192.168.0.1', '192.168.178.1', '198.18.0.1', '198.19.255.255', '198.51.100.7', '203.0.113.7', '224.0.0.1', '239.255.255.255', '240.0.0.1', '255.255.255.255',
    '::', '::1', 'fe80::1', 'fe80::1%12', 'fc00::1', 'fd12:3456::1', 'ff02::1', 'fec0::1', '100::1', '5f00::1',
    // IPv4 inside IPv6: mapped, compatible, translated, NAT64 (also for local use), 6to4, Teredo, ISATAP.
    '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:8.8.8.8', '::127.0.0.1', '::ffff:0:127.0.0.1', '64:ff9b::127.0.0.1', '64:ff9b::8.8.8.8', '64:ff9b:1::1', '2002:7f00:1::1', '2002:808:808::1', '2001:0:1234::1', '2001::1',
    '2607:f8b0:4005::5efe:127.0.0.1', '2607:f8b0:4005:1:200:5efe:10.0.0.1', '2001:db8::1', '2001:10::1', '2001:20::1', '3fff::1', '4000::1', 'rubbish', '', '1.2.3', '1.2.3.4.5',
  ])('%s is one', (address) => { expect(isPublic(address)).toBe(false); });
  it.each(['8.8.8.8', '1.1.1.1', '9.255.255.255', '11.0.0.0', '100.63.255.255', '100.128.0.0', '126.255.255.255', '128.0.0.0', '169.253.0.1', '172.15.255.255', '172.32.0.0', '192.0.1.0', '192.167.255.255', '192.169.0.0', '198.17.255.255', '198.20.0.0', '223.255.255.255',
    '2606:4700:4700::1111', '2001:4860:4860::8888', '2001:200::1', '2a00:1450:4001:82a::200e', '2003::1', '3ffe::1'])('%s is none', (address) => { expect(isPublic(address)).toBe(true); });
});

describe('where a request may go', () => {
  it.each(['http://localhost/', 'http://LOCALHOST:4300/', 'http://localhost./', 'http://a.localhost/', 'http://printer.local/', 'http://metadata.google.internal/', 'http://box.home.arpa/', 'http://router/',
    'http://127.0.0.1/', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[::ffff:7f00:1]/', 'http://192.168.0.1/', 'https://169.254.169.254/latest/', 'http://[fe80::1]/', 'http://[64:ff9b::7f00:1]/', '/api/v1/session', '//127.0.0.1/x',
  ])('not to %s, without looking it up', async (url) => { await expect(goTo(url)).rejects.toThrow(REFUSED); });
  it.each(['http://0x7f.1/', 'http://2130706433/', 'http://017700000001/', 'http://127.1/', 'http://0x7f000001/', 'http://0177.0.0.1/', 'http://134744072/', 'http://%31%32%37.0.0.1/', 'http://１２７.0.0.1/', 'http://127。0。0。1/', 'http:\\\\0x7f.1\\'])('not to an address written like %s', async (url) => {
    await expect((async () => goTo(url))()).rejects.toThrow('four numbers with dots');
  });
  it.each(['ftp://example.com/', 'file:///C:/Windows/win.ini', 'data:text/plain,x', 'javascript:1', 'ws://example.com/'])('not with %s', async (url) => { await expect((async () => goTo(url))()).rejects.toThrow('http:// or https://'); });
  it.each(['http://user:word@example.com/', 'http://user@example.com/', 'http://:word@example.com/', 'http://example.com@127.0.0.1/'])('not with a user or password: %s', async (url) => { await expect((async () => goTo(url))()).rejects.toThrow('user or password'); });

  it('goes to the address that was checked, IPv4 first', async () => {
    expect(await goTo('https://example.com/', { addresses: ['2606:4700::1', '93.184.216.34'] })).toBe('93.184.216.34');
    expect(await goTo('https://example.com/', { addresses: ['2606:4700::1'] })).toBe('2606:4700::1');
    expect(await goTo('http://93.184.216.34/')).toBe('93.184.216.34');
    expect(await goTo('http://93.184.216.34.:8080/')).toBe('93.184.216.34');
  });
  it('refuses a name if any of its addresses is special', async () => {
    for (const bad of ['127.0.0.1', '10.1.1.1', '::1', '::ffff:192.168.0.1']) await expect(goTo('https://example.com/', { addresses: ['93.184.216.34', bad] })).rejects.toThrow(REFUSED);
  });
  it('says when a name has no address', async () => {
    await expect(goTo('https://nowhere.example/', { addresses: [] })).rejects.toThrow('There is no address with the name “nowhere.example”.');
    await expect(goTo('https://nowhere.example/')).rejects.toThrow('There is no address with the name');
  });
  it('lets an exception through for its host and port only', async () => {
    const allowed = [{ host: 'NAS.local', port: 5000 }, { host: '192.168.0.9', port: 80 }, { host: '::1', port: 81 }];
    expect(await goTo('http://nas.local:5000/', { allowed, addresses: ['192.168.0.20'] })).toBe('192.168.0.20');
    await expect(goTo('http://nas.local/', { allowed })).rejects.toThrow(REFUSED);
    await expect(goTo('http://other.nas.local:5000/', { allowed })).rejects.toThrow(REFUSED);
    expect(await goTo('http://192.168.0.9/', { allowed })).toBe('192.168.0.9');
    await expect(goTo('https://192.168.0.9/', { allowed })).rejects.toThrow(REFUSED);
    expect(await goTo('http://[0:0::1]:81/', { allowed })).toBe('::1');
    // A name that leads to an address on the list.
    expect(await goTo('http://office.example/', { allowed, addresses: ['192.168.0.9'] })).toBe('192.168.0.9');
    await expect(goTo('http://office.example:8080/', { allowed, addresses: ['192.168.0.9'] })).rejects.toThrow(REFUSED);
  });
});

describe('an address on the internet that is this computer or stands beside it', () => {
  const own = ['127.0.0.1', '8.8.4.4', '::1', 'fe80::1%eth0', 'fe80::2', '2a02:8100:12:3400:aaaa::7'];
  it.each(['8.8.4.4', '2a02:8100:12:3400:aaaa::7', '2a02:8100:12:3400::1', '2a02:8100:12:34ff::9'])('%s is not public', (address) => { expect(isPublic(address, own)).toBe(false); });
  it.each(['8.8.4.5', '2a02:8100:12:3500::1', '2a02:8100:13:3400::1', '2606:4700:4700::1111'])('%s is', (address) => { expect(isPublic(address, own)).toBe(true); });
  it('looks at this computer itself', () => {
    const here = Object.values(networkInterfaces()).flatMap((all) => all ?? []).map(({ address }) => address).filter((address) => !address.includes('%'));
    expect(here.length).toBeGreaterThan(0);
    for (const address of here) expect(isPublic(address)).toBe(false);
  });
});
