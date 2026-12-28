import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { heldInBase } from '../../src/extensions/frame/held.ts';
import { wire } from '../../src/extensions/frame/wiring.ts';
import { doomed } from '../../src/table/askDelete.ts';
import { changesOf, forgetChanges } from '../../src/table/openChanges.ts';
import { base, FakeBase, rec, use, when } from './fakeBase.ts';
import { madeUp, open, place, start, TITLE } from './openPlace.ts';

const live = vi.hoisted(() => ({ heard: new Set<(message: object) => void>() }));
vi.mock('../../src/state/live.ts', () => ({ live: { listen: (listener: (message: object) => void) => { live.heard.add(listener); return () => { live.heard.delete(listener); }; }, watch: () => Promise.resolve() } }));
const tell = (message: object): void => { for (const listener of [...live.heard]) listener({ tableId: 'tblTasks', changed: [], gone: [], ...message }); };

let server: FakeBase;
const settle = async (ms = 100): Promise<void> => { await vi.advanceTimersByTimeAsync(ms); };
beforeEach(() => {
  vi.useFakeTimers();
  server = madeUp();
});
afterEach(() => { forgetChanges(); live.heard.clear(); vi.useRealTimers(); vi.unstubAllGlobals(); });

/** Refused, and nothing was written. */
const no = async (work: Promise<unknown>, text: RegExp): Promise<void> => {
  const said = work.then(() => 'It was let through', (error: Error) => error.message);
  await settle();
  expect(await said).toMatch(text);
  expect(server.written).toEqual([]);
};

describe('what an extension reads in a base', () => {
  it('is only the records that the place shows, with the chosen fields and nothing else', async () => {
    const { watch, news, titles } = start(place());
    watch();
    await settle();
    expect(titles()).toEqual(['Paint', 'Build']);
    expect(news.at(-1)).toMatchObject({ hasMore: false, total: 2 });
    expect(JSON.stringify(news)).not.toMatch(/gold|tin|shut|"open"|fldState|fldSecret/);
  });
  it('leaves out a field that the place does not show, even if it stands for something', async () => {
    const { now, watch, news } = start(place({}, [{ fieldId: 'fldTitle' }, { fieldId: 'fldWho', shown: false, editable: true }, { fieldId: 'fldState', shown: false }]));
    expect(now.held['tasks']).toMatchObject({ fields: { title: [{ id: 'fldTitle' }], who: [] }, may: ['create', 'delete'] });
    watch();
    await settle();
    expect(JSON.stringify(news)).not.toMatch(/fldWho|Ann/);
  });
  it('is nothing at all if the place has a condition about a field that this person can not see', async () => {
    const { watch, news } = start(place({ filter: { match: 'any', items: [open, when(['fldGone', 'is', 'x'])] } }));
    watch();
    await settle();
    expect(news).toEqual([{ records: [], hasMore: false, total: 0 }]);
    expect(server.asked).toEqual([]);
  });
  it('keeps the conditions of the place whatever the extension asks for', async () => {
    for (const filter of [when(['fldTitle', 'is', 'Hide']), { match: 'any', items: [{ fieldId: 'fldTitle', operator: 'isNot', value: '' }] }]) {
      const { watch, titles } = start(place());
      watch({ filter: filter as never });
      await settle();
      expect(titles()).not.toContain('Hide');
    }
    const either = start(place({ filter: { match: 'any', items: [...open.items, { fieldId: 'fldTitle', operator: 'is', value: 'x' }] } }));
    either.watch({ filter: when(['fldTitle', 'contains', 'i']) as never });
    await settle();
    expect(either.titles()).toEqual(['Paint', 'Build']);
  });
  it('searches only in the chosen fields, so that nobody finds out by it what stands in others', async () => {
    const { watch, titles, news } = start(place({ filter: when(['fldHours', 'gt', 0]) }));
    watch({ search: 'gold' });
    await settle();
    expect([titles(), news.at(-1).total]).toEqual([[], 0]);
    expect(server.asked[0]?.body).toMatchObject({ search: 'gold', fields: ['fldTitle', 'fldWho'] });
  });
  it('refuses a condition or an order by a field that was not chosen', async () => {
    for (const wanted of [{ filter: when(['fldSecret', 'is', 'gold']) }, { sort: [{ fieldId: 'fldSecret', direction: 'asc' }] }, { filter: { match: 'all', items: [when(['fldState', 'is', 'shut'])] } }]) {
      const { watch, news } = start(place());
      watch(wanted as never);
      await settle();
      expect(news).toEqual([{ trouble: expect.stringMatching(/other fields/) }]);
    }
    expect(server.asked).toEqual([]);
  });
  it('comes in the order of the place, or in the one that the extension wants', async () => {
    const [mine, theirs] = [start(place({ sort: [{ fieldId: 'fldSecret', direction: 'desc' }] })), start(place({ sort: [{ fieldId: 'fldSecret', direction: 'desc' }] }))];
    mine.watch(); theirs.watch({ sort: [{ fieldId: 'fldTitle', direction: 'asc' }] });
    await settle();
    expect([mine.titles(), theirs.titles()]).toEqual([['Build', 'Paint'], ['Build', 'Paint']]);
    expect(server.asked.map(({ body }) => body.sort)).toEqual([[{ field: 'fldSecret', direction: 'desc' }], [{ field: 'fldTitle', direction: 'asc' }]]);
  });
  it('is empty for a table that this person can not read, or that nobody has chosen', async () => {
    const { watch, news } = start(place(), base([]));
    watch();
    await settle();
    expect(news).toEqual([{ records: [], hasMore: false, total: 0 }]);
    expect(server.asked).toEqual([]);
  });
  it('comes only when all of it is there, and says when there is more', async () => {
    server = new FakeBase({ tblTasks: Object.fromEntries(Array.from({ length: 1200 }, (_, index) => [`n${index}`, { fldTitle: `T${index}`, fldState: 'open' }])) });
    // The first part is there long before the others.
    server.wait = (_route, body) => (body.start > 0 ? 300 : 0);
    const { watch, news } = start(place());
    watch({ limit: 1100 });
    await settle(2000);
    expect(news.map(({ records, hasMore, total }) => [records.length, hasMore, total])).toEqual([[1100, true, 1200]]);
  });
  it('follows changes of others, also when a condition is about a field that the extension does not have', async () => {
    const { watch, titles } = start(place());
    watch();
    await settle();
    Object.assign(server.find('open2')!.fields, { fldState: 'shut' });
    tell({ type: 'records', readAt: 9000, changed: [{ ...server.find('open2'), revision: 5, fields: { fldTitle: 'Build', fldWho: [] } }] });
    await settle(5000);
    expect(titles()).toEqual(['Paint']);
  });
  it('is told to the extension without anything that the server said', async () => {
    server.refuse = () => ({ code: 'invalidRequest', message: 'The field "Salary" is hidden' });
    const { watch, news } = start(place());
    watch();
    await settle();
    expect(news.at(-1)).toEqual({ trouble: 'This did not work' });
    server.refuse = () => null;
    tell({ type: 'again' });
    await settle(5000);
    expect(news.at(-1)).toMatchObject({ total: 2 });
  });
  it('gets the new conditions of the place while it is open, and nothing more once it was left', async () => {
    const { now, wiring, watch, titles, news } = start(place());
    const leave = watch();
    await settle();
    now.held = heldInBase(base(), place({ filter: when(['fldState', 'is', 'shut']) }));
    wiring.renew();
    await settle();
    expect(titles()).toEqual(['Hide']);
    now.held = {};
    wiring.renew();
    expect(news.at(-1)).toEqual({ records: [], hasMore: false, total: 0 });
    leave();
    const { length } = news;
    now.held = heldInBase(base(), place());
    wiring.renew();
    await settle();
    expect([news.length, live.heard.size]).toEqual([length, 0]);
  });
});

describe('what an extension changes in a base', () => {
  it('is saved like a change of the person, and can be undone with its name', async () => {
    const { wiring, watch, titles } = start(place());
    watch();
    await settle();
    const done = wiring.update('tasks', [{ id: rec('open1'), fields: { fldTitle: 'Paint it' } }]);
    await settle();
    await done;
    await settle();
    expect(titles()).toEqual(['Paint it', 'Build']);
    const changes = changesOf({ baseId: 'appA', tableId: 'tblTasks' });
    expect(changes.state.get().undo.map(({ label }) => label)).toEqual(['Change by Board']);
    const undone = changes.undo();
    await settle();
    await undone;
    expect(server.find('open1')?.fields['fldTitle']).toBe('Paint');
    // What stood there before was known from the list.
    expect(server.asked.filter(({ route }) => route.startsWith('GET'))).toEqual([]);
  });
  it('is refused for a field that is not chosen, not allowed, or can not be written by anybody', async () => {
    const { wiring } = start(use({ ...TITLE, sum: ['fldSum'] }, [{ fieldId: 'fldTitle' }, { fieldId: 'fldWho', editable: true }, { fieldId: 'fldSum', editable: true }, { fieldId: 'fldHours', editable: true, shown: false }]));
    for (const id of ['fldTitle', 'fldSum', 'fldHours', 'fldSecret', '__proto__', 'toString']) {
      await no(wiring.update('tasks', [{ id: rec('open1'), fields: { fldWho: null } }, { id: rec('open2'), fields: Object.fromEntries([[id, 'x']]) }]), /can not be changed here/);
    }
  });
  it('is refused for a record outside of the conditions, however the extension got its ID', async () => {
    const { wiring, opened } = start(place());
    await no(wiring.update('tasks', [{ id: rec('open1'), fields: { fldTitle: 'x' } }, { id: rec('shut1'), fields: { fldTitle: 'x' } }]), /no such record/);
    await no(wiring.remove('tasks', [rec('open1'), rec('shut1')]), /no such record/);
    await no(wiring.remove('tasks', [rec('nobody')]), /no such record/);
    wiring.open('tasks', rec('shut1'));
    wiring.open('other', rec('open1'));
    await settle();
    expect(opened).toEqual([]);
    wiring.open('tasks', rec('open1'));
    await settle();
    expect(opened).toEqual([['tasks', rec('open1')]]);
  });
  it('is refused if the record was in the list but no longer meets the conditions', async () => {
    const { wiring, watch } = start(place());
    watch();
    await settle();
    Object.assign(server.find('open1')!.fields, { fldState: 'shut' });
    await no(wiring.update('tasks', [{ id: rec('open1'), fields: { fldTitle: 'x' } }]), /no such record/);
  });
  it('asks once for records that stand together', async () => {
    const { wiring } = start(place());
    const done = wiring.update('tasks', [{ id: rec('open1'), fields: { fldTitle: 'a' } }, { id: rec('open2'), fields: { fldTitle: 'b' } }]);
    await settle();
    await done;
    expect(server.asked.filter(({ route }) => route.endsWith('/list'))).toHaveLength(1);
    expect(server.asked.find(({ route }) => route.endsWith('/list'))?.body).toMatchObject({ fields: [] });
  });
  it('is only what the place allows and the person may do', async () => {
    const [closed, reader] = [start(place({ allowCreate: false, allowDelete: false }, [{ fieldId: 'fldTitle' }])), start(place(), base(['record.read']))];
    for (const { wiring } of [closed, reader]) {
      await no(wiring.create('tasks', [{}]), /can not be done here/);
      await no(wiring.update('tasks', [{ id: rec('open1'), fields: {} }]), /can not be done here/);
      await no(wiring.remove('tasks', [rec('open1')]), /can not be done here/);
    }
    await no(closed.wiring.create('people', [{}]), /no such table/);
    await no(closed.wiring.create('constructor', [{}]), /no such table/);
  });
  it('stops at a right that went away while something was being looked up', async () => {
    const { wiring, now } = start(place());
    server.refuse = () => { now.held = heldInBase(base(), place({ allowDelete: false })); return null; };
    await no(wiring.remove('tasks', [rec('open1')]), /can not be done here/);
  });
  it('makes and deletes records, and lists show it at once', async () => {
    const { wiring, watch, titles } = start(place({ filter: null }));
    watch();
    await settle();
    const made = wiring.create('tasks', [{ fldTitle: 'New' }]);
    await settle();
    expect(await made).toEqual([rec('new1')]);
    expect(titles()).toEqual(['Paint', 'Build', 'Hide', 'New']);
    const gone = wiring.remove('tasks', [rec('new1')]);
    await settle();
    await gone;
    expect(titles()).toEqual(['Paint', 'Build', 'Hide']);
    expect(changesOf({ baseId: 'appA', tableId: 'tblTasks' }).state.get().undo.map(({ label }) => label)).toEqual(['New record by Board', 'Deleted by Board']);
  });
  it('fails in words that say nothing new, and the author hears the rest', async () => {
    const { wiring, refused } = start(place({ filter: null }));
    server.refuse = () => ({ code: 'invalidValue', message: 'The rule "Secret plan" forbids it', path: ['records', 0, 'fields', 'fldTitle'] });
    await expect(Promise.all([wiring.update('tasks', [{ id: rec('open1'), fields: { fldTitle: 'x' } }]).catch((error: Error) => { throw new Error(error.message); }), settle()])).rejects.toThrow(/^This value does not fit the field "title"$/);
    server.refuse = () => ({ code: 'conflict', message: 'Salary has changed' });
    await expect(Promise.all([wiring.create('tasks', [{ fldTitle: 'x' }]), settle()])).rejects.toThrow(/^Something else was changed at the same time$/);
    expect(refused).toEqual(['The rule "Secret plan" forbids it', 'Salary has changed']);
  });
});

it('behind a page the person is asked before something is deleted that can not come back', async () => {
  const page = 'appA~itfA~pagA~0~';
  const held = heldInBase({ ...base(), id: page as never }, place({ filter: null }));
  const wiring = wire({ name: 'Board', held: () => held, onOpen: () => {}, onFile: () => {} });
  const refused = no(wiring.remove('tasks', [rec('open1')]), /did not want/);
  await settle();
  doomed.get()?.answer(false);
  await refused;
  const done = wiring.remove('tasks', [rec('open1')]);
  await settle();
  doomed.get()?.answer(true);
  await settle();
  await done;
  expect(server.written[0]?.query).toBe('page=pagA&item=0');
});
