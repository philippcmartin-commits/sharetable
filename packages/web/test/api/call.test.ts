import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROUTES } from '@sharetable/shared';
import { ADDRESSES } from '../../src/api/addresses.ts';
import { ApiError } from '../../src/api/ApiError.ts';
import { addressOf, call, setAround, setCsrfToken } from '../../src/api/call.ts';

const answers: { status: number; body: unknown }[] = [];
const asked: { url: string; init: RequestInit }[] = [];
const headersOf = (index: number) => asked[index]?.init.headers as Record<string, string>;
beforeEach(() => {
  answers.length = 0; asked.length = 0;
  setCsrfToken('first');
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    asked.push({ url, init });
    const next = answers.shift();
    if (!next) throw new TypeError('no network');
    return Response.json(next.body, { status: next.status });
  });
});
afterEach(() => { vi.unstubAllGlobals(); setAround({ signedOut: () => {}, confirm: () => Promise.resolve(false) }); });
const refused = (code: string, status = 401) => ({ status, body: { error: { code, message: 'No' } } });

describe('asking the server', () => {
  it('knows the address of every route', () => {
    expect(ADDRESSES).toEqual(Object.fromEntries(Object.entries(ROUTES).map(([name, { method, path }]) => [name, `${method} ${path}`])));
  });
  it('fills in parameters so that none can become another address', () => {
    expect(addressOf('readBase', { baseId: '../users?x=1' })).toBe('/api/v1/bases/..%2Fusers%3Fx%3D1');
  });
  it('sends the token with changes only, and takes over a new one', async () => {
    answers.push({ status: 200, body: { workspaces: [] } }, { status: 200, body: { csrfToken: 'second' } }, { status: 200, body: {} });
    await call('listWorkspaces');
    await call('signIn', { body: { email: 'a@example.com', password: 'x' } });
    await call('signOut');
    expect([headersOf(0)['x-csrf-token'], headersOf(1)['x-csrf-token'], headersOf(2)['x-csrf-token']]).toEqual([undefined, 'first', 'second']);
  });
  it('asks for the password once and tries again', async () => {
    const confirm = vi.fn(() => Promise.resolve(true));
    setAround({ signedOut: () => {}, confirm });
    answers.push(refused('passwordNeeded'), { status: 200, body: {} });
    await call('removeUser', { params: { userId: 'usr1' } });
    expect([asked.length, confirm.mock.calls.length]).toEqual([2, 1]);
    answers.push(refused('passwordNeeded'), refused('passwordNeeded'));
    await expect(call('removeUser', { params: { userId: 'usr1' } })).rejects.toMatchObject({ code: 'passwordNeeded' });
    expect(asked.length).toBe(4);
  });
  it('says when the session is over, except where that is the question', async () => {
    const signedOut = vi.fn();
    setAround({ signedOut, confirm: () => Promise.resolve(false) });
    answers.push(refused('notSignedIn'), refused('notSignedIn'));
    await expect(call('session')).rejects.toBeInstanceOf(ApiError);
    expect(signedOut).not.toHaveBeenCalled();
    await expect(call('listWorkspaces')).rejects.toBeInstanceOf(ApiError);
    expect(signedOut).toHaveBeenCalledOnce();
  });
  it('sends the secret of a form beside a file in a header, and tells how far the file is', async () => {
    const sent: { address: string; headers: Record<string, string>; body: unknown }[] = [];
    vi.stubGlobal('XMLHttpRequest', class {
      readonly headers: Record<string, string> = {};
      readonly upload = new EventTarget();
      readonly #heard = new EventTarget();
      status = 200; responseText = '{"id":"att1"}'; address = '';
      open(_: string, address: string): void { this.address = address; }
      setRequestHeader(name: string, value: string): void { this.headers[name] = value; }
      addEventListener(name: string, listener: () => void): void { this.#heard.addEventListener(name, listener); }
      send(body: unknown): void {
        sent.push({ address: this.address, headers: this.headers, body });
        this.upload.dispatchEvent(Object.assign(new Event('progress'), { lengthComputable: true, loaded: 1, total: 4 }));
        this.#heard.dispatchEvent(new Event('load'));
      }
    });
    const shares: number[] = [];
    const body = new FormData();
    expect(await call('uploadToForm', { params: { fieldId: 'fldA' }, body, formSecret: 'hidden', onProgress: (share) => { shares.push(share); } })).toEqual({ id: 'att1' });
    expect([shares, asked]).toEqual([[0.25], []]);
    expect(sent).toMatchObject([{ headers: { 'x-form-secret': 'hidden' }, body }]);
    expect(sent[0]?.address).not.toContain('hidden');
  });
  it('tells a server that is away from one that refuses', async () => { await expect(call('listWorkspaces')).rejects.toMatchObject({ code: 'offline' }); });
});
