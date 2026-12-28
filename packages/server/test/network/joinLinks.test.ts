import { describe, expect, it } from 'vitest';
import { readJoinLink } from '@sharetable/shared';
import type { NetworkAnswer } from '@sharetable/shared';
import { joinLinkOf, mailedInviteLink } from '../../src/network/join.ts';

const FINGERPRINT = '0123456789ABCDEF'.repeat(4).replace(/..(?!$)/g, '$&:');
const print = '0123456789abcdef'.repeat(4);
const INVITE = 'inv_Abc-def_0123456789';
const authority = { certificate: 'PEM', fingerprint: FINGERPRINT, validUntil: '2030-01-01T00:00:00.000Z' };
const OWN: Omit<NetworkAnswer, 'joinLink'> = { network: { kind: 'certificate', port: 4343 }, addresses: ['https://studio.local:4343', 'https://192.168.7.7:4343'], problem: null, authority };
const PROXY: Omit<NetworkAnswer, 'joinLink'> = { network: { kind: 'proxy', port: 4343, address: 'https://tables.example.com', from: null, before: null }, addresses: ['https://tables.example.com'], problem: null, authority };
const read = (link: string | null) => (link === null ? null : readJoinLink(link));

describe('the link to join, for each kind of network', () => {
  it('with an own certificate: the best address first, the fingerprint, and the other addresses', () => {
    expect(read(joinLinkOf(OWN, INVITE))).toEqual({ origin: 'https://studio.local:4343', fingerprint: print, invite: INVITE, others: ['https://192.168.7.7:4343'] });
    expect(read(joinLinkOf(OWN, null))?.invite).toBeNull();
  });
  it('behind a program in front: no fingerprint, although an authority from before is still there', () => {
    expect(read(joinLinkOf(PROXY, INVITE))).toEqual({ origin: 'https://tables.example.com', fingerprint: null, invite: INVITE, others: [] });
  });
  it.each([
    ['closed', { ...OWN, network: { kind: 'off' } }], ['not opened', { ...OWN, addresses: [], problem: 'portUsed' }], ['a certificate that nobody accepts today', { ...OWN, problem: 'notValid' }],
    ['only this computer', { ...PROXY, addresses: ['https://localhost:4343'] }], ['only this computer as a number', { ...PROXY, addresses: ['https://127.0.0.1:4343', 'https://127.8.8.8', 'https://[::1]:4343', 'https://app.localhost'] }],
  ] as const)('there is none if the network is: %s', (_what, now) => { expect(joinLinkOf(now as typeof OWN, INVITE)).toBeNull(); });
  it('never names this computer among the other addresses', () => {
    expect(read(joinLinkOf({ ...OWN, addresses: [...OWN.addresses, 'https://localhost:4343'] }, null))?.others).toEqual(['https://192.168.7.7:4343']);
  });
  it('a new name of the computer is no reason to have none: the addresses still work', () => { expect(joinLinkOf({ ...OWN, problem: 'changed' }, null)).not.toBeNull(); });
});
describe('the link in a mail', () => {
  it('begins with the entered address, and brings the others only with a fingerprint', () => {
    expect(read(mailedInviteLink('https://192.168.7.7:4343', OWN, INVITE).link)).toEqual({ origin: 'https://192.168.7.7:4343', fingerprint: print, invite: INVITE, others: ['https://studio.local:4343'] });
    expect(read(mailedInviteLink('https://other.example.com', PROXY, INVITE).link)).toEqual({ origin: 'https://other.example.com', fingerprint: null, invite: INVITE, others: [] });
  });
  it('says so if the entered address is this computer', () => {
    expect(mailedInviteLink('http://localhost:4300', OWN, INVITE)).toEqual({ link: `http://localhost:4300/invite#${INVITE}`, isOnlyHere: true });
  });
});
