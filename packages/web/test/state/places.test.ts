import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import type { ApiError as ApiErrorType } from '../../src/api/ApiError.ts';

vi.mock('../../src/state/live.ts', () => ({ live: { listen: () => () => {}, open: () => {}, close: () => {} } }));
const answers = new Map<string, () => unknown>();
vi.mock('../../src/api/call.ts', () => ({ setAround: () => {}, setCsrfToken: () => {}, allowRequests: () => {}, call: vi.fn(async (name: string) => answers.get(name)?.()) }));
let places: typeof import('../../src/state/places.ts');
let session: typeof import('../../src/state/session.ts');
let ApiError: typeof ApiErrorType;
beforeEach(async () => {
  vi.useFakeTimers(); vi.resetModules(); answers.clear();
  ({ ApiError } = await import('../../src/api/ApiError.ts'));
  places = await import('../../src/state/places.ts');
  session = await import('../../src/state/session.ts');
});
afterEach(() => { vi.useRealTimers(); });
const fail = (name: string, code: string) => { answers.set(name, () => { throw new ApiError(code as never, code); }); };
const flush = () => vi.advanceTimersByTimeAsync(0);

describe('one request that fails', () => {
  const baseId = newId('base');
  it('leaves the open base on the screen, and it is tried again', async () => {
    answers.set('readBase', () => ({ id: baseId, name: 'Old', tables: [] }));
    places.openBase(baseId);
    await flush();
    for (const code of ['serverError', 'offline', 'tooManyRequests']) {
      fail('readBase', code);
      await places.loadBase();
      expect(places.currentBase()).toMatchObject({ name: 'Old' });
    }
    answers.set('readBase', () => ({ id: baseId, name: 'New', tables: [] }));
    await vi.advanceTimersByTimeAsync(6000);
    expect(places.currentBase()).toMatchObject({ name: 'New' });
  });
  it('takes the base away when it is gone or out of reach', async () => {
    answers.set('readBase', () => ({ id: baseId, name: 'Old', tables: [] }));
    places.openBase(baseId);
    await flush();
    fail('readBase', 'notFound');
    await places.loadBase();
    expect(places.currentBase()).toBeNull();
  });
  it('does not cover the page, unless the server says that the session is over', async () => {
    answers.set('session', () => ({ user: { id: 'usrA' } }));
    await session.loadSession();
    fail('session', 'serverError');
    await session.loadSession();
    expect(session.session.get().state).toBe('signedIn');
    fail('session', 'notSignedIn');
    // Something is unsaved, so the page is kept.
    (await import('../../src/state/leaving.ts')).holdPage();
    await vi.advanceTimersByTimeAsync(11_000);
    expect(session.session.get().state).toBe('ended');
  });
});
