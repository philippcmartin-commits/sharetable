import { newId, ssoProviderSchema } from '@sharetable/shared';
import type { SsoProviderView } from '@sharetable/shared';
import { describe, expect, it } from 'vitest';
import { domainsIn, formOf, inputOf, losesPeople, missingIn, needsSecret } from '../../src/sso/providerForm.ts';

const known: SsoProviderView = {
  id: newId('provider'), name: 'Example Company', issuer: 'https://login.example.com/', clientId: 'sharetable', ownNetwork: false, byAddress: true, domains: ['example.com', 'example.org'],
  makesAccounts: true, confirmsAddresses: true, checksSecondFactor: false, needsSecret: false, people: 3, onlyWay: 0,
};
describe('the form for a provider', () => {
  it('sends back what it got, and the server takes it', () => {
    const { id: _, needsSecret: _needs, people: _people, onlyWay: _only, ...stored } = known;
    expect(ssoProviderSchema.parse(inputOf(formOf(known)))).toEqual(stored);
    expect(missingIn(formOf(known), known)).toEqual({});
  });
  it('leaves nothing about addresses behind when that is switched off', () => {
    const input = inputOf({ ...formOf(known), byAddress: false });
    expect(input).toMatchObject({ byAddress: false, domains: [], makesAccounts: false, confirmsAddresses: false });
    expect(ssoProviderSchema.safeParse(input).success).toBe(true);
  });
  it('asks for the secret again when the provider is another one, or it was lost', () => {
    const form = formOf(known);
    expect(needsSecret(form, known)).toBe(false);
    for (const change of [{ issuer: 'https://login.example.com' }, { clientId: 'other' }, { ownNetwork: true }]) expect(missingIn({ ...form, ...change }, known), JSON.stringify(change)).toHaveProperty('secret');
    expect(missingIn(form, { ...known, needsSecret: true })).toHaveProperty('secret');
    expect(missingIn({ ...form, name: 'Other' }, known)).toEqual({});
  });
  it('says what is missing', () => {
    expect(Object.keys(missingIn({ ...formOf(null), byAddress: true }, null))).toEqual(['name', 'issuer', 'clientId', 'secret', 'domains']);
    const form = { ...formOf(known), secret: 's' };
    for (const issuer of ['http://login.example.com', 'login.example.com', 'https://', 'https://a.example/?x=1']) expect(missingIn({ ...form, issuer }, known), issuer).toHaveProperty('issuer');
    for (const domains of ['', 'example', 'https://example.com', 'example.com, x']) expect(missingIn({ ...form, domains }, known), domains).toHaveProperty('domains');
  });
  it('reads domains as people write them', () => { expect(domainsIn(' @Example.com, example.org;example.com\nsub.example.com')).toEqual(['example.com', 'example.org', 'sub.example.com']); });
  it('warns before everybody loses their connection', () => {
    expect(losesPeople({ ...formOf(known), issuer: 'https://other.example' }, known)).toBe(true);
    expect(losesPeople(formOf(known), known)).toBe(false);
    expect(losesPeople({ ...formOf(known), issuer: 'https://other.example' }, { ...known, people: 0 })).toBe(false);
  });
});
