import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ada = { user: { id: 'usrA', name: 'Ada', email: 'ada@example.com' }, viewingAs: null, csrfToken: 'one' };
const ben = { ...ada, user: { id: 'usrB', name: 'Ben', email: 'ben@example.com' }, csrfToken: 'other' };
const refused = (code: string, status = 401) => ({ status, body: { error: { code, message: code } } });
type Answer = { status?: number; body: unknown } | 'offline';
/** What the server says next, by method and path. */
const server = new Map<string, Answer>();
const asked: { what: string; csrf: string | undefined }[] = [];
const replaced: string[] = [];
let session: typeof import('../../src/state/session.ts');
let leaving: typeof import('../../src/state/leaving.ts');
let call: typeof import('../../src/api/call.ts')['call'];

beforeEach(async () => {
  vi.resetModules();
  server.clear(); asked.length = 0; replaced.length = 0;
  vi.stubGlobal('location', { pathname: '/app1', hash: '', replace: (path: string) => { replaced.push(path); }, reload: () => { replaced.push('again'); } });
  const notes = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => notes.get(key) ?? null, setItem: (key: string, text: string) => { notes.set(key, text); } });
  vi.stubGlobal('fetch', async (url: string, init: { method: string; headers: Record<string, string> }) => {
    const what = `${init.method} ${url.replace('/api/v1/', '')}`;
    asked.push({ what, csrf: init.headers['x-csrf-token'] });
    const answer = server.get(what) ?? { body: {} };
    if (answer === 'offline') throw new TypeError('no network');
    return Response.json(answer.body, { status: answer.status ?? 200 });
  });
  session = await import('../../src/state/session.ts');
  leaving = await import('../../src/state/leaving.ts');
  ({ call } = await import('../../src/api/call.ts'));
  server.set('GET session', { body: ada });
  await session.loadSession();
});
afterEach(() => { vi.unstubAllGlobals(); });
const state = (): string => session.session.get().state;
const listens = async (work: Promise<unknown>): Promise<unknown> => Promise.race([work.catch((error: Error) => error.message), new Promise((resolve) => { setTimeout(() => { resolve('no answer'); }, 20); })]);

describe('a session that ends by itself', () => {
  beforeEach(async () => {
    leaving.holdPage();
    server.set('GET workspaces', refused('notSignedIn'));
    await expect(call('listWorkspaces')).rejects.toThrow();
  });
  it('keeps who it was, and nothing more is sent but what signing in needs', async () => {
    expect([state(), session.signedInAs()?.user.name]).toEqual(['ended', 'Ada']);
    asked.length = 0;
    await expect(call('createWorkspace', { body: { name: 'X' } })).rejects.toMatchObject({ code: 'notSignedIn' });
    expect(asked).toEqual([]);
  });
  it('goes on for the same person, and says that everything is old', async () => {
    server.set('GET session', { body: { ...ada, csrfToken: 'two' } });
    await session.sessionBegun();
    expect([state(), session.renewed.get(), replaced]).toEqual(['signedIn', 1, []]);
    await call('createWorkspace', { body: { name: 'X' } });
    expect(asked.at(-1)).toEqual({ what: 'POST workspaces', csrf: 'two' });
  });
  it('drops everything for somebody else, before anything is sent in their name', async () => {
    const release = leaving.holdPage();
    server.set('GET session', { body: ben });
    await session.sessionBegun();
    asked.length = 0;
    expect([replaced, session.signedInAs(), leaving.isPageHeld()]).toEqual([['/'], null, false]);
    expect(await listens(call('createWorkspace', { body: { name: 'X' } }))).toBe('no answer');
    expect(asked).toEqual([]);
    release();
  });
  it('drops everything too when the page was seen with the rights of someone else', async () => {
    server.set('GET session', { body: { ...ada, viewingAs: { userId: 'usrB', baseId: 'app1', name: 'Ben' } } });
    await session.sessionBegun();
    expect(replaced).toEqual(['again']);
  });
  it('stays covered while nobody knows', async () => {
    server.set('GET session', 'offline');
    await session.loadSession();
    expect([state(), replaced]).toEqual(['ended', []]);
  });
  it('drops everything for another account, also when the server is away', async () => {
    server.set('DELETE session', 'offline');
    await session.changeAccount();
    expect([replaced, session.signedInAs()]).toEqual([['/'], null]);
  });
});
it('a session that ends while nothing is unsaved leaves nothing in memory', async () => {
  server.set('GET workspaces', refused('notSignedIn'));
  expect(await listens(call('listWorkspaces'))).toBe('notSignedIn');
  expect([replaced, session.signedInAs()]).toEqual([['again'], null]);
  // The page that comes then says why, and nothing about the person.
  expect(sessionStorage.getItem('signInNote')).toBe(session.endedText());
});
it('an answer from before the session ended does not uncover the page', async () => {
  leaving.holdPage();
  let arrive: (answer: Response) => void = () => {};
  const real = globalThis.fetch;
  vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => { arrive = resolve; }));
  const slow = session.loadSession();
  vi.stubGlobal('fetch', real);
  server.set('GET workspaces', refused('notSignedIn'));
  await expect(call('listWorkspaces')).rejects.toThrow();
  arrive(Response.json(ada));
  await slow;
  expect(state()).toBe('ended');
});
it('a slow "not signed in" about the session before covers nothing, and is asked again', async () => {
  server.set('POST session', { body: { csrfToken: 'two' } });
  let arrive: (answer: Response) => void = () => {};
  const real = globalThis.fetch;
  vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => { arrive = resolve; }));
  const slow = call('listWorkspaces');
  vi.stubGlobal('fetch', real);
  await call('signIn', { body: { email: 'ada@example.com', password: 'x' } });
  server.set('GET workspaces', { body: { workspaces: [] } });
  arrive(Response.json({ error: { code: 'notSignedIn', message: 'No' } }, { status: 401 }));
  expect([await slow, state()]).toEqual([{ workspaces: [] }, 'signedIn']);
});

describe('signing out', () => {
  it.each(['offline', refused('busy', 503), refused('serverError', 500)] as Answer[])('says so when it did not work: %o', async (answer) => {
    server.set('DELETE session', answer);
    await expect(session.signOut()).rejects.toThrow();
    expect([state(), replaced]).toEqual(['signedIn', []]);
  });
  it.each([{ body: {} }, refused('notSignedIn')] as Answer[])('keeps nothing when the server has confirmed it: %o', async (answer) => {
    server.set('DELETE session', answer);
    await session.signOut();
    expect([session.signedInAs(), replaced]).toEqual([null, ['/']]);
  });
});
it('a password question ends with the session', async () => {
  server.set('DELETE users/usrX', refused('passwordNeeded'));
  const removing = expect(call('removeUser', { params: { userId: 'usrX' } })).rejects.toMatchObject({ code: 'passwordNeeded' });
  await vi.waitFor(() => { expect(session.passwordQuestion.get()).not.toBeNull(); });
  server.set('GET workspaces', refused('notSignedIn'));
  await expect(call('listWorkspaces')).rejects.toThrow();
  await removing;
  expect(session.passwordQuestion.get()).toBeNull();
});
