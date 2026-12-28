import { describe, expect, it } from 'vitest';
import { readJoinLink, writeJoinLink } from '../src/index.ts';

const print = '0123456789abcdef'.repeat(4);
const invite = 'inv_Abc-def_0123456789';
const full = { origin: 'https://studio.local:4343', fingerprint: print, invite, others: ['https://192.168.1.20:4343', 'https://[fd00::1]:4343'] };

describe('the link to join', () => {
  it.each([['everything', full], ['no invite', { ...full, invite: null }], ['an ordinary certificate', { origin: 'https://tables.example.com', fingerprint: null, invite, others: [] }], ['only the address', { origin: 'https://tables.example.com', fingerprint: null, invite: null, others: [] }]])('comes back as it was: %s', (_, link) => {
    expect(readJoinLink(writeJoinLink(link))).toEqual(link);
  });
  it('sends nothing but the address to a server', () => {
    const { pathname, search, hash } = new URL(writeJoinLink(full));
    expect([pathname, search]).toEqual(['/join', '']);
    expect(hash).toContain(invite);
  });
  it('takes a fingerprint as Node writes it', () => {
    expect(readJoinLink(writeJoinLink({ ...full, fingerprint: print.toUpperCase().replace(/..(?!$)/g, '$&:') }))?.fingerprint).toBe(print);
  });
  it('survives a mail that breaks it into lines', () => {
    const text = writeJoinLink(full);
    expect(readJoinLink(`  ${text.slice(0, 40)}\r\n ${text.slice(40)}\n`)).toEqual(full);
  });
  it.each([
    ['nothing', ''], ['a word', 'studio'], ['without encryption', `http://studio.local:4343/join#1.${print}..`], ['another page', `https://studio.local/invite#1.${print}..`],
    ['a name and password', 'https://a:b@studio.local/join#1...'], ['no version', 'https://studio.local/join'], ['a newer version', `https://studio.local/join#2.${print}..`],
    ['half a fingerprint', `https://studio.local/join#1.${print.slice(1)}..`], ['a strange invite', 'https://studio.local/join#1..a%22b%22c%22d%22e%22f..'], ['a strange other address', 'https://studio.local/join#1...javascript%3Aalert(1)'],
    ['another address without encryption', 'https://studio.local/join#1...http%3A%2F%2F192.168.1.2'], ['a broken sign', 'https://studio.local/join#1...%E0%A4%A'], ['too many addresses', `https://studio.local/join#1...${Array(6).fill('https%3A%2F%2Fa.local').join()}`],
    ['far too long', `https://studio.local/join#1...${'a'.repeat(3000)}`],
  ])('is not read from %s', (_, text) => { expect(readJoinLink(text)).toBeNull(); });
});
