import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LIVE_CLOSE, newId } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { deleteRecords, updateRecords } from '../../src/data/records/write.ts';
import { contentSite } from '../handlers/contentSite.ts';
import type { ContentSite, Member } from '../handlers/contentSite.ts';
import { c, gate, p, tables, where } from '../records/fixture.ts';
import { FakeSocket } from './fakeSocket.ts';
import { Screen, brief, pause, rules, until } from './screen.ts';

type RecordId = Id<'record'>;
const { projects, tasks, contracts } = tables;
const all = gate();
let site: ContentSite;
let ben: Member;
let count = 0;
beforeAll(async () => { site = await contentSite({ live: { messagesPerMinute: 12, recordsPerMinute: 50 } }); });
beforeEach(async () => { count += 1; ben = await site.member(`Ben${count}`, 'editor'); });
const make = (name: string): RecordId => site.create(projects, { [p.name]: name });
const remove = (id: RecordId) => { deleteRecords(site.store, all, { tableId: projects, ids: [id] }); };

describe('a record that is gone before the client names it', () => {
  it('is said to be gone when it was in the first query', async () => {
    const id = make('Ghost');
    const screen = await (await Screen.open(site, ben)).watch({ [projects]: [] });
    screen.take();
    const { records } = (await ben.send('POST', `${projects}/records/query`, { pageSize: 100 })).body as { records: { id: RecordId }[] };
    const page = records.map((record) => record.id);
    expect(page).toContain(id);
    remove(id);
    // Nobody named it yet, and a hidden record that is deleted must not be noticeable.
    expect(await screen.news()).toEqual([]);
    await screen.watch({ [projects]: page });
    expect(brief(await screen.news())).toEqual([[projects, [], [id]]]);
  });
  it('is said to be gone when it came in a message, each time it is named', async () => {
    const screen = await (await Screen.open(site, ben)).watch({ [projects]: [] });
    screen.take();
    const id = make('Fresh');
    expect(brief(await screen.news())).toEqual([[projects, [id], []]]);
    remove(id);
    expect(await screen.news()).toEqual([]);
    for (let turn = 0; turn < 2; turn += 1) {
      await screen.watch({ [projects]: [id] });
      expect(brief(await screen.news())).toEqual([[projects, [], [id]]]);
    }
  });
});

describe('guessed IDs', () => {
  it('are all gone, whether hidden, deleted, never there or in a closed table, and nothing comes later', async () => {
    const rule = rules(site);
    rule.rows(ben.id, projects, where(p.name, 'doesNotContain', 'secret'));
    const hidden = make('secret');
    const deleted = make('Old');
    deleteRecords(site.store, all, { tableId: projects, ids: [deleted] });
    const invented = newId('record');
    const elsewhere = site.create(contracts, { [c.title]: 'Paper' });
    rule.role(ben.id, 'table', contracts, 'none');
    const screen = await (await Screen.open(site, ben)).watch({ [projects]: [hidden, deleted, invented, elsewhere], [contracts]: [elsewhere], [newId('table')]: [invented] });
    const [, ...told] = brief(await screen.news()) as [unknown, ...[string, string[], string[]][]];
    expect(told.map(([, changed, gone]) => [changed, gone])).toEqual([[[], [hidden, deleted, invented, elsewhere]], [[], [elsewhere]], [[], [invented]]]);
    updateRecords(site.store, all, { tableId: projects, records: [{ id: hidden, fields: { [p.budget]: 5 } }] });
    deleteRecords(site.store, all, { tableId: projects, ids: [hidden] });
    expect(await screen.news()).toEqual([]);
  });
});

describe('watching', () => {
  it('starts with a message that names the new tables, so that a client knows from when on it misses nothing', async () => {
    const screen = await (await Screen.open(site, ben)).watch({ [projects]: [] });
    expect(screen.fresh).toEqual([projects]);
    await screen.watch({ [projects]: [], [tasks]: [] });
    expect(screen.fresh).toEqual([tasks]);
    await screen.watch({ [tasks]: [] });
    expect(screen.fresh).toEqual([]);
    await screen.watch({ [tasks]: [] }, newId('base'));
    expect(screen.fresh).toEqual([tasks]);
  });
  it('is worked on once for many requests, with the newest', async () => {
    const [one, two] = [make('One'), make('Two')];
    const socket = FakeSocket.open(site, ben);
    for (let turn = 0; turn < 9; turn += 1) socket.watch({ [tasks]: [one] });
    socket.watch({ [projects]: [one, two] });
    await until('the watch', () => socket.all('watching').length > 0);
    await pause(40);
    expect(socket.all('watching').map((message) => message.tables)).toEqual([[projects]]);
    updateRecords(site.store, all, { tableId: projects, records: [{ id: two, fields: { [p.name]: 'Three' } }] });
    await until('the change', () => socket.all('records').length > 0);
    socket.close();
  });
});

describe('a person', () => {
  const many = (length: number) => Array.from({ length }, () => newId('record'));
  it('has a number of messages per minute for all connections together, also for new ones', async () => {
    const other = await site.member(`Cai${count}`, 'editor');
    const sockets = [FakeSocket.open(site, ben), FakeSocket.open(site, ben), FakeSocket.open(site, other)];
    for (let turn = 0; turn < 6; turn += 1) for (const socket of sockets) socket.watch({ [projects]: [] });
    expect(sockets.map((socket) => socket.closed)).toEqual([null, null, null]);
    sockets[0]!.watch({ [projects]: [] });
    sockets[2]!.watch({ [projects]: [] });
    expect(sockets.map((socket) => socket.closed)).toEqual([LIVE_CLOSE.tooMany, null, null]);
    const again = FakeSocket.open(site, ben);
    again.watch({ [projects]: [] });
    expect(again.closed).toBe(LIVE_CLOSE.tooMany);
    for (const socket of sockets) socket.close();
  });
  it('can name a number of records per minute, however they are spread', async () => {
    const sockets = [FakeSocket.open(site, ben), FakeSocket.open(site, ben)];
    sockets[0]!.watch({ [projects]: many(20), [tasks]: many(10) });
    sockets[1]!.watch({ [projects]: many(20) });
    expect(sockets.map((socket) => socket.closed)).toEqual([null, null]);
    sockets[1]!.watch({ [projects]: many(1) });
    expect(sockets.map((socket) => socket.closed)).toEqual([null, LIVE_CLOSE.tooMany]);
    sockets[0]!.close();
  });
});
