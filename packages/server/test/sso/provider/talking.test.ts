import { afterEach, describe, expect, it } from 'vitest';
import type { ServerResponse } from 'node:http';
import { CLIENT, newKey } from '../invented.ts';
import { web } from '../../scripts/web.ts';
import { EVE, problemOf, talk } from './talk.ts';

const HOUR = 3_600_000;
const METADATA = '/.well-known/openid-configuration';
const waiting: ServerResponse[] = [];
afterEach(() => { for (const response of waiting.splice(0)) response.destroy(); });

describe('the metadata', () => {
  it('have to name the entered issuer, exactly', async () => {
    for (const issuer of ['https://evil.example', undefined, 7]) {
      const { other, client, provider } = await talk();
      other.lies.metadata = (data) => ({ ...data, issuer });
      expect(await problemOf(() => client.tryOut(provider))).toBe('issuer');
    }
    const { other, client, provider } = await talk();
    expect(await problemOf(() => client.tryOut({ ...provider, issuer: `${other.issuer}/` }))).toBe('issuer');
  });
  it('have to have only HTTPS addresses', async () => {
    for (const name of ['authorization_endpoint', 'token_endpoint', 'jwks_uri', 'userinfo_endpoint']) {
      const { other, client, provider } = await talk();
      other.lies.metadata = (data) => ({ ...data, [name]: `http://127.0.0.1:${other.port}/x` });
      expect(await problemOf(() => client.tryOut(provider)), name).toBe('address');
      other.lies.metadata = (data) => ({ ...data, [name]: 'javascript:alert(1)' });
      expect(await problemOf(() => client.tryOut(provider)), name).toBe('address');
    }
    const { client, provider } = await talk();
    expect(await problemOf(() => client.tryOut({ ...provider, issuer: provider.issuer.replace('https', 'http') }))).toBe('address');
  });
  it('that are no metadata are refused', async () => {
    for (const lie of ['<html>', '[]', 'null', '{"issuer":', {}]) {
      const { other, client, provider } = await talk();
      other.lies.metadata = () => (typeof lie === 'string' ? lie : { issuer: other.issuer });
      expect(await problemOf(() => client.tryOut(provider))).toBe('answer');
    }
    const { other, client, provider } = await talk();
    other.lies.metadata = (data) => ({ ...data, token_endpoint_auth_methods_supported: ['private_key_jwt'] });
    expect(await problemOf(() => client.tryOut(provider))).toBe('method');
  });
});

describe('a request to the provider', () => {
  it('reaches this computer only with an exception, for exactly this port, also from the metadata', async () => {
    const { other, client, provider } = await talk();
    expect(await problemOf(() => client.tryOut({ ...provider, allowed: null }))).toBe('address');
    expect(await problemOf(() => client.tryOut({ ...provider, allowed: { host: '127.0.0.1', port: 1 } }))).toBe('address');
    expect(other.asked).toEqual([]);
    const inside = await web((_, response) => { response.end('{}'); });
    other.lies.metadata = (data) => ({ ...data, jwks_uri: `https://127.0.0.1:${inside.port}/keys` });
    expect(await problemOf(() => client.tryOut(provider))).toBe('address');
    expect(inside.connections()).toBe(0);
  });
  it('goes nowhere when a name leads into the own network', async () => {
    const { other, client, provider } = await talk({ resolve: () => Promise.resolve(['10.0.0.7']) });
    expect(await problemOf(() => client.tryOut({ ...provider, issuer: `https://login.example.com:${other.port}`, allowed: null }))).toBe('address');
  });
  it('follows no redirect', async () => {
    const inside = await web((_, response) => { response.end('{}'); });
    for (const path of [METADATA, '/keys', '/token']) {
      const { other, whoIs } = await talk();
      other.lies.instead = (asked, response) => { if (asked !== path) return false; response.writeHead(302, { location: `${inside.url}/admin`, 'content-type': 'application/json' }).end('{}'); return true; };
      expect(await problemOf(whoIs), path).toBe(path === '/token' ? 'code' : 'answer');
    }
    expect(inside.connections()).toBe(0);
  });
  it('waits only so long, also for an answer that comes letter by letter', async () => {
    const { other, client, provider } = await talk({ seconds: 0.4 });
    other.lies.instead = (_, response) => { waiting.push(response); return true; };
    expect(await problemOf(() => client.tryOut(provider))).toBe('unreachable');
    other.lies.instead = (_, response) => { waiting.push(response); response.writeHead(200); const timer = setInterval(() => { response.write(' '); }, 50); response.on('close', () => { clearInterval(timer); }); return true; };
    expect(await problemOf(() => client.tryOut(provider))).toBe('unreachable');
  });
  it('reads only so much', async () => {
    const { other, client, provider } = await talk();
    other.lies.metadata = (data) => ({ ...data, more: 'x'.repeat(600_000) });
    expect(await problemOf(() => client.tryOut(provider))).toBe('tooLarge');
  });
  it('needs a certificate that counts', async () => {
    const { client, provider } = await talk({ ca: (await talk()).other.certificate });
    expect(await problemOf(() => client.tryOut(provider))).toBe('certificate');
  });
});

describe('the code', () => {
  it('is given back with the client secret and the secret of PKCE, and only the challenge goes through the browser', async () => {
    const { other, client, provider, leaving, whoIs } = await talk();
    await whoIs();
    const { authorization, body } = other.asked.find(({ path }) => path === '/token') ?? {};
    expect(authorization).toMatch(/^Basic /);
    expect(Object.fromEntries(body ?? [])).toEqual({ grant_type: 'authorization_code', code: expect.any(String) as string, redirect_uri: leaving.redirectUri, code_verifier: leaving.verifier });
    const url = await client.leavingTo(provider, leaving);
    expect([url.includes(leaving.verifier), url.includes(CLIENT.secret)]).toEqual([false, false]);
    expect(Object.fromEntries(new URL(url).searchParams)).toMatchObject({ response_type: 'code', scope: 'openid email', state: 'state-1', nonce: 'nonce-1', code_challenge_method: 'S256' });
    const again = new URL(await client.leavingTo(provider, { ...leaving, again: true, wantsName: true })).searchParams;
    expect([again.get('prompt'), again.get('max_age'), again.get('scope')]).toEqual(['login', '0', 'openid email profile']);
    expect([JSON.parse(again.get('claims') ?? ''), new URL(url).searchParams.has('claims')]).toEqual([{ id_token: { auth_time: { essential: true } } }, false]);
  });
  it('can take the secret along in the body, if the provider knows only that', async () => {
    const { other, whoIs } = await talk();
    other.lies.metadata = (data) => ({ ...data, token_endpoint_auth_methods_supported: ['client_secret_post'] });
    expect((await whoIs()).subject).toBe('eve-1');
    expect(other.asked.at(-2)?.authorization).toBe(undefined);
  });
  it('is worth nothing with another secret, or after the address of the return changed', async () => {
    const { other, whoIs } = await talk();
    expect(await problemOf(() => whoIs(EVE, { verifier: 'w'.repeat(43) }))).toBe('code');
    expect(await problemOf(() => whoIs(EVE, { redirectUri: 'http://localhost:4300/other' }))).toBe('code');
    other.client.secret = 'changed';
    expect(await problemOf(whoIs)).toBe('code');
  });
  it('has to come from the provider that was asked, if it says so or could', async () => {
    const { other, whoIs, wait } = await talk();
    expect((await whoIs(EVE, { iss: other.issuer })).subject).toBe('eve-1');
    expect(await problemOf(() => whoIs(EVE, { iss: 'https://evil.example' }))).toBe('issuer');
    other.lies.metadata = (data) => ({ ...data, authorization_response_iss_parameter_supported: true });
    wait(HOUR);
    expect(await problemOf(whoIs)).toBe('issuer');
    expect((await whoIs(EVE, { iss: other.issuer })).subject).toBe('eve-1');
  });
});

describe('what is remembered', () => {
  it('counts for an hour', async () => {
    const { other, whoIs, wait } = await talk();
    await whoIs(); await whoIs(); wait(HOUR - 1); await whoIs();
    expect([other.count(METADATA), other.count('/keys')]).toEqual([1, 1]);
    wait(1); await whoIs();
    expect([other.count(METADATA), other.count('/keys')]).toEqual([2, 2]);
  });
  it('a new key is fetched, but not more than once a minute', async () => {
    const { other, whoIs, wait } = await talk();
    await whoIs();
    other.key = newKey('ES256');
    expect(await problemOf(whoIs)).toBe('token: key');
    expect(other.count('/keys')).toBe(1);
    wait(60_000);
    expect((await whoIs()).subject).toBe('eve-1');
    for (let time = 0; time < 5; time += 1) { other.lies.header = (head) => ({ ...head, kid: `made-up-${time}` }); expect(await problemOf(whoIs)).toBe('token: key'); }
    expect(other.count('/keys')).toBe(2);
  });
  it('a failure counts for a moment, so that nobody makes us ask all the time', async () => {
    const { other, whoIs, wait } = await talk();
    other.lies.instead = (_, response) => { response.writeHead(500).end('{}'); return true; };
    for (let time = 0; time < 5; time += 1) expect(await problemOf(whoIs)).toBe('answer');
    expect(other.asked.length).toBe(1);
    other.lies = {};
    wait(10_000);
    expect((await whoIs()).subject).toBe('eve-1');
  });
  it('one request is enough for many at once', async () => {
    const { other, client, provider, leaving } = await talk();
    await Promise.all(Array.from({ length: 10 }, () => client.leavingTo(provider, leaving)));
    expect(other.count(METADATA)).toBe(1);
  });
});
