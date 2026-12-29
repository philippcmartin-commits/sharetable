import { beforeAll, describe, expect, it, vi } from 'vitest';
import { helpers } from './board.ts';
import type { Helpers } from './board.ts';

let s: Helpers;
beforeAll(async () => { s = await helpers(); }, 60_000);
/** The four that a link may ask at once stay under way until `release`. `held`: how many of them have arrived. */
function holdFour() {
  const { memory } = s.running.parts.store;
  const real = memory.ready.bind(memory);
  let [open, held] = [(): void => undefined, 0];
  const gate = new Promise<void>((resolve) => { open = resolve; });
  const spy = vi.spyOn(memory, 'ready').mockImplementation(async (...args) => { if (held < 4) { held += 1; await gate; } return real(...args); });
  return { held: () => held, release: () => { open(); spy.mockRestore(); } };
}
const CLOSINGS = [['off', { isOn: false }], ['with another password', { password: 'harbour-crane-19' }]] as const;

describe.each(CLOSINGS)('a link that is closed: %s', (_, closing) => {
  it('lets nothing through that still waited for its turn, and writes nothing', async () => {
    const link = await s.linkFor();
    const version = await s.versionOf(link.secret, s.roof);
    const name = (await s.cells(s.roof))[s.name];
    const hold = holdFour();
    const running = Array.from({ length: 4 }, () => s.records(link.secret, {}, s.onPage));
    await vi.waitFor(() => { expect(hold.held()).toBe(4); });
    const waiting = [s.write(link.secret, s.roof, { [s.name]: 'Too late' }, { version }), s.records(link.secret, {}, s.onPage), s.look(link.secret, s.boardPage)];
    // Something else that was asked after them has its answer, so they have found their link and stand in the lane.
    for (let i = 0; i < 5; i += 1) await s.cells(s.roof);
    expect((await s.update(link.id, closing)).status).toBe(200);
    hold.release();
    expect((await Promise.all([...running, ...waiting])).map(({ status }) => status)).toEqual(Array.from({ length: 7 }, () => 404));
    expect((await s.cells(s.roof))[s.name]).toBe(name);
  });
});
it.each([['off', 'is_on = 0'], ['with another password', "password_hash = 'x'"]])('doesn’t give out a list that was worked out while the link was closed: %s', async (_, sql) => {
  const link = await s.linkFor();
  const { store } = s.running.parts;
  const real = store.look.bind(store);
  vi.spyOn(store, 'look').mockImplementationOnce(((...args: Parameters<typeof store.look>) => { s.db.prepare(`UPDATE view_links SET ${sql} WHERE id = ?`).run(link.id); return real(...args); }) as typeof store.look);
  expect((await s.records(link.secret, {}, s.onPage)).status).toBe(404);
});
