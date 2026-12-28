import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetChanges } from '../../src/table/openChanges.ts';
import { FakeBase, rec, when } from './fakeBase.ts';
import { madeUp, place, start } from './openPlace.ts';

vi.mock('../../src/state/live.ts', () => ({ live: { listen: () => () => {}, watch: () => Promise.resolve() } }));
let server: FakeBase;
const settle = async (ms = 100): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
beforeEach(() => {
  vi.useFakeTimers();
  server = madeUp();
});
afterEach(() => { forgetChanges(); vi.useRealTimers(); vi.unstubAllGlobals(); });

/** Refused, and nothing was written. */
const no = async (work: Promise<unknown>, text: RegExp): Promise<void> => {
  const said = work.then(() => 'It was let through', (error: Error) => error.message);
  await settle();
  expect(await said).toMatch(text);
  expect(server.written).toEqual([]);
};

describe('links that an extension sets in a base', () => {
  const blue = place({ filter: null }, [{ fieldId: 'fldTitle' }, { fieldId: 'fldWho', editable: true, linkChoices: when(['fldTeam', 'is', 'blue']) }]);
  it('are not possible as long as nobody has said which records can be chosen, but may be taken away', async () => {
    const { wiring } = start(place({ filter: null }));
    await no(wiring.update('tasks', [{ id: rec('open2'), fields: { fldWho: [rec('bob')] } }]), /can not be chosen/);
    await no(wiring.create('tasks', [{ fldWho: [rec('bob')] }]), /can not be chosen/);
    await no(wiring.update('tasks', [{ id: rec('open1'), fields: { fldWho: [rec('ann'), rec('bob')] } }]), /can not be chosen/);
    const done = wiring.update('tasks', [{ id: rec('open1'), fields: { fldWho: null } }]);
    await settle();
    await done;
    expect(server.find('open1')?.fields['fldWho']).toBeNull();
    const all = start(place({ filter: null }, [{ fieldId: 'fldTitle' }, { fieldId: 'fldWho', editable: true, linkChoices: when() }]));
    const linked = all.wiring.update('tasks', [{ id: rec('open2'), fields: { fldWho: [rec('bob')] } }]);
    await settle();
    await linked;
    expect(server.find('open2')?.fields['fldWho']).toEqual([rec('bob')]);
  });
  it('are only to records that the place offers', async () => {
    const { wiring } = start(blue);
    await no(wiring.update('tasks', [{ id: rec('open2'), fields: { fldWho: [rec('bob'), rec('ann')] } }]), /can not be chosen/);
    await no(wiring.update('tasks', [{ id: rec('open2'), fields: { fldWho: [{ id: rec('ann') }] } }]), /can not be chosen/);
    await no(wiring.create('tasks', [{ fldWho: [rec('bob')] }, { fldWho: [rec('ann')] }]), /can not be chosen/);
    await no(wiring.update('tasks', [{ id: rec('open2'), fields: { fldWho: ['Ann'] } }]), /IDs of records/);
    await no(wiring.update('tasks', [{ id: rec('open2'), fields: { fldWho: { name: 'Ann' } } }]), /IDs of records/);
    const done = wiring.update('tasks', [{ id: rec('open2'), fields: { fldWho: [rec('bob'), rec('cem')] } }]);
    await settle();
    await done;
    expect(server.written).toHaveLength(1);
  });
  it('may stay if they were there before', async () => {
    const { wiring } = start(blue);
    const done = wiring.update('tasks', [{ id: rec('open1'), fields: { fldWho: [rec('ann'), rec('bob')] } }]);
    await settle();
    await done;
    expect(server.find('open1')?.fields['fldWho']).toEqual([rec('ann'), rec('bob')]);
  });
});

it('a long list is told as a whole or not at all, because somebody could count what is in it', async () => {
  const many = Object.fromEntries(Array.from({ length: 900 }, (_one, at) => [`m${at}`, { fldTitle: `Task ${at}`, fldState: 'open', fldWho: [] }]));
  const long = new FakeBase({ tblTasks: many, tblPeople: {} });
  let lists = 0;
  long.wait = (route) => (route.endsWith('/list') && (lists += 1) > 1 ? 2000 : 0);
  const { watch, news } = start(place());
  watch({ limit: 900 });
  await settle(1000);
  expect(news.map(({ records }) => records.length)).toEqual([]);
  await settle(20_000);
  expect(lists).toBeGreaterThan(1);
  expect(news.at(-1)).toMatchObject({ total: 900, hasMore: false });
  expect(new Set(news.map(({ records }) => records.length))).toEqual(new Set([900]));
});
