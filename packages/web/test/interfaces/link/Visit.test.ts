import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newId } from '@sharetable/shared';
import { Visit } from '../../../src/interfaces/link/Visit.ts';
import { addressIn, partsOf } from '../../../src/interfaces/link/place.ts';

const SECRET = 'a-secret-that-is-long-enough';
const page = { id: newId('page'), name: 'Projects', type: 'list' };
type Asked = { secret: string; pass?: string; password?: string; again?: boolean };
let asked: Asked[] = [];
/** null: closed. */
let answer: object | null = null;
const refuse = (code: string, status: number): Response => Response.json({ error: { code, message: 'This link is closed, or it needs a password' } }, { status });
let respond: () => Response = () => (answer ? Response.json(answer) : refuse('notFound', 404));
beforeEach(() => {
  asked = [];
  answer = { pass: 'one', name: 'Desk', pages: [page] };
  respond = () => (answer ? Response.json(answer) : refuse('notFound', 404));
  const kept = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); }, removeItem: (key: string) => { kept.delete(key); } });
  vi.stubGlobal('fetch', async (_: string, { body }: { body: string }) => { asked.push(JSON.parse(body) as Asked); return respond(); });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('looking at an interface by link', () => {
  it('opens it once, and afterwards only asks whether it is still open', async () => {
    const visit = new Visit(SECRET);
    await visit.open();
    const first = visit.state.get();
    expect(first).toEqual({ state: 'open', name: 'Desk', pages: [page] });
    expect(await visit.lookAgain()).toBe(true);
    // The same object, so that nothing is drawn again.
    expect(visit.state.get()).toBe(first);
    expect(asked).toEqual([{ secret: SECRET }, { secret: SECRET, pass: 'one', again: true }]);
  });
  it('takes everything away when it is closed, and forgets what came for the password', async () => {
    const visit = new Visit(SECRET);
    await visit.open();
    answer = null;
    expect(await visit.lookAgain()).toBe(false);
    expect(visit.state.get()).toEqual({ state: 'closed' });
    await new Visit(SECRET).open();
    expect(asked.at(-1)).toEqual({ secret: SECRET });
  });
  it('stays on the screen while the server only can\'t answer', async () => {
    const visit = new Visit(SECRET);
    await visit.open();
    respond = () => refuse('serverError', 503);
    expect(await visit.lookAgain()).toBe(true);
    expect(visit.state.get().state).toBe('open');
    const late = new Visit(SECRET);
    await late.open();
    expect(late.state.get().state).toBe('failed');
  });
  it('gets in with the password, says what the server says to a wrong one, and knows it after loading the page again', async () => {
    answer = null;
    const visit = new Visit(SECRET);
    await visit.open();
    await expect(visit.enter('wrong')).rejects.toThrow('This link is closed, or it needs a password');
    expect(visit.state.get()).toEqual({ state: 'closed' });
    answer = { pass: 'for it', name: 'Desk', pages: [page] };
    await visit.enter('right');
    expect(visit.state.get().state).toBe('open');
    await new Visit(SECRET).open();
    expect(asked.slice(1)).toEqual([{ secret: SECRET, password: 'wrong' }, { secret: SECRET, password: 'right' }, { secret: SECRET, pass: 'for it' }]);
  });
  it('keeps what came for one link apart from another in the same tab', async () => {
    const [first, second] = ['sharetable_view_invented-one', 'sharetable_view_invented-two'] as const;
    await new Visit(first).open();
    await new Visit(second).open();
    await new Visit(first).open();
    expect(asked).toEqual([{ secret: first }, { secret: second }, { secret: first, pass: 'one' }]);
  });
  it('says nothing any more after it was left', async () => {
    const visit = new Visit(SECRET);
    const opening = visit.open();
    visit.leave();
    await opening;
    expect(visit.state.get()).toEqual({ state: 'loading' });
  });
});
it('has the page behind the secret in the address', () => {
  expect(partsOf(addressIn('abc', page.id).replace('/v', ''))).toEqual({ secret: 'abc', pageId: page.id });
  expect([partsOf(''), partsOf('#abc')]).toEqual([{ secret: '', pageId: null }, { secret: 'abc', pageId: null }]);
});
