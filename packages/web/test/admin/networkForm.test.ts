import { describe, expect, it } from 'vitest';
import type { NetworkAnswer } from '@sharetable/shared';
import { fingerprintText } from '../../src/join/InstallByHand.tsx';
import { formOf, inputOf, isChanged, isSettled } from '../../src/admin/networkForm.ts';

const proxy = { kind: 'proxy', port: 4343, address: 'https://tables.example.com', from: null, before: null } as const;
const answer = (more: Partial<NetworkAnswer>): NetworkAnswer => ({ network: { kind: 'off' }, addresses: [], problem: null, authority: null, joinLink: null, ...more });

describe('the form for the network', () => {
  it('sends what it was filled with, and nothing while something is missing', () => {
    expect(inputOf(formOf(proxy))).toEqual(proxy);
    expect(inputOf({ ...formOf(proxy), from: ' 172.18.0.0/16 ' })).toEqual({ ...proxy, from: '172.18.0.0/16' });
    for (const wrong of [{ address: ' ' }, { port: '' }, { port: '0' }, { port: '70000' }, { port: '4.5' }]) expect(inputOf({ ...formOf(proxy), ...wrong })).toBeNull();
    expect(inputOf({ ...formOf(proxy), kind: 'off', port: '' })).toEqual({ kind: 'off' });
  });
  it('knows whether there is something to save', () => {
    expect(isChanged(formOf(proxy), proxy)).toBe(false);
    expect(isChanged({ ...formOf(proxy), from: '10.0.0.5' }, proxy)).toBe(true);
    expect(isChanged({ ...formOf({ kind: 'off' }), port: '99' }, { kind: 'off' })).toBe(false);
    expect(isChanged({ ...formOf({ kind: 'off' }), kind: 'certificate' }, { kind: 'off' })).toBe(true);
  });
  it('waits until the addresses are those of the new door, not of the one before', () => {
    const certificate = { kind: 'certificate', port: 4343 } as const;
    expect(isSettled(answer({ network: certificate }))).toBe(false);
    expect(isSettled(answer({ network: certificate, addresses: ['https://pc:4400'] }))).toBe(false);
    expect(isSettled(answer({ network: certificate, addresses: ['https://pc:4343'] }))).toBe(true);
    expect(isSettled(answer({ network: { kind: 'certificate', port: 443 }, addresses: ['https://pc'] }))).toBe(true);
    expect(isSettled(answer({ network: proxy, addresses: ['https://pc:4343'] }))).toBe(false);
    expect(isSettled(answer({ network: certificate, problem: 'portUsed' }))).toBe(true);
    expect([isSettled(answer({})), isSettled(answer({ addresses: ['https://pc:4343'] }))]).toEqual([true, false]);
  });
  it('shows a fingerprint in groups', () => { expect(fingerprintText('ab:cd:ef:01:23')).toBe('ABCD EF01 23'); });
});
