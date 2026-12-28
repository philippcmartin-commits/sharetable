import type { Id } from '@sharetable/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { emptyRecord } from '../../src/data/records/create.ts';
import { waitingLooks } from '../../src/data/syncs/looks.ts';
import { askRecords, keepUp } from '../../src/data/syncs/names/again.ts';
import { recordsNamed } from '../../src/data/syncs/names/list.ts';
import { readSync } from '../../src/data/syncs/rows.ts';
import { house } from './house.ts';
import type { Copy, House } from './house.ts';

/** When a link that follows names looks for one again: only for names that changed, and never to the loss of a link that somebody has. */
let h: House;
let firms: Id<'table'>;
let firm: Id<'field'>;
let link: Id<'field'>;
let copy: Copy;
let own: Id<'table'>;
let ownName: Id<'field'>;
let follows: Id<'field'>;
let elm: Id<'record'>;
const path = () => `${h.syncsOf(h.clients)}/${copy.id}`;
const linkedIn = async (field: string) => (await h.column(h.clients, copy.tableId, field)).map((cell) => (cell as { name: string }[] | null)?.map(({ name }) => name) ?? null);
const follow = async (more: object = {}): Promise<Id<'field'>> => { const { fieldId } = await h.work.must('ada', 'POST', `${path()}/names`, { namesFieldId: copy.of(link), table: { id: own }, makes: false, name: 'Client', withReverse: true, ...more }); await h.settled(); return fieldId; };
const task = async (name: string, ...ids: string[]) => { const id = await h.work.add(h.work.tasks, { [h.work.name]: name, [link]: ids }); await h.settled(); return id; };
const mine = async (name: string) => { const id = await h.add(h.clients, own, { [ownName]: name }); await h.settled(); return id; };
const rename = async (id: string, name: string) => { await h.change(h.clients, own, id, { [ownName]: name }); await h.settled(); };
const kinds = async () => (await h.log(copy.id)).map(({ kind }) => kind);

beforeEach(async () => {
  h = await house();
  const made = await h.table(h.work.base, 'Firms', [{ name: 'Firm', type: 'text', options: {} }]);
  [firms, firm] = [made.id, made.fields[0]!];
  link = await h.field(h.work.base, h.work.tasks, { name: 'For', type: 'link', options: { tableId: firms, withReverse: false, single: false } });
  elm = await h.work.add(firms, { [firm]: 'Elm' });
  await task('Poster', elm);
  copy = await h.sync([h.work.name, link]);
  const table = await h.table(h.clients, 'My clients', [{ name: 'Name', type: 'text', options: {} }, { name: 'City', type: 'text', options: {} }]);
  [own, ownName] = [table.id, table.fields[0]!];
});

describe('a name that several records here have', () => {
  it('is linked as soon as only one has it, whichever way the others went', async () => {
    const [one, two, three] = [await mine('Elm'), await mine('Elm'), await mine('Elm')];
    follows = await follow();
    expect(await linkedIn(follows)).toEqual([null]);
    await rename(one, 'Oak');
    expect(await linkedIn(follows)).toEqual([null]);
    await h.trash(h.clients, own, [two]);
    await h.settled();
    expect(await linkedIn(follows)).toEqual([['Elm']]);
    // From now on it is this record, whatever others are called.
    await rename(one, 'Elm');
    await rename(three, 'Elm and sons');
    expect(await linkedIn(follows)).toEqual([['Elm and sons']]);
    expect((await kinds()).filter((kind) => kind === 'namesShared')).toHaveLength(1);
  });
  it('is linked to the one that is left when the linked one goes', async () => {
    const [one, two] = [await mine('Elm'), await mine('Oak')];
    follows = await follow();
    await rename(two, 'Elm');
    await h.trash(h.clients, own, [one]);
    await h.settled();
    const [cell] = await h.column(h.clients, copy.tableId, follows);
    expect(cell).toMatchObject([{ id: two }]);
  });
  it('is never taken from a list that is a moment behind', async () => {
    const one = await mine('Elm');
    await follow();
    const { store } = h.work.running.parts;
    const named = (name: string) => { const look = store.lookAtBase(h.clients)!; try { return recordsNamed(look.stage, copy.id, own, name); } finally { look.release(); } };
    expect([named('Elm'), named('Oak')]).toEqual([[one], []]);
    store.transaction(h.clients, { userId: null, via: 'system' }, (stage) => { stage.setCell(own, one, ownName, 'Oak', true); }, () => undefined);
    expect(named('Elm')).toEqual([]);
    await h.settled();
    expect([named('Elm'), named('Oak')]).toEqual([[], [one]]);
  });
});

describe('only what changed is looked for', () => {
  it('and not one record more', async () => {
    follows = await follow();
    await task('Flyer', await h.work.add(firms, { [firm]: 'Oak' }));
    const looks = () => Number(h.work.db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'sync_looks'").get()?.['seq'] ?? 0);
    const before = looks();
    const other = await mine('Birch');
    await rename(other, 'Beech');
    expect(looks()).toBe(before);
    await rename(other, 'Oak');
    expect([looks(), await linkedIn(follows)]).toEqual([before + 1, [null, ['Oak']]]);
  });
  it('also in a second link to the same table that makes no records itself', async () => {
    follows = await follow();
    const again = await h.field(h.work.base, h.work.tasks, { name: 'Also for', type: 'link', options: { tableId: firms, withReverse: false, single: false } });
    await h.work.must('ada', 'PATCH', path(), { fields: [{ fieldId: h.work.name }, { fieldId: link }, { fieldId: again }] });
    await h.settled();
    const makes = await follow({ namesFieldId: copy.of(again), makes: true, name: 'Made' });
    expect(await linkedIn(follows)).toEqual([null]);
    // Another task makes the record, and the first one has been waiting for it.
    await h.work.add(h.work.tasks, { [h.work.name]: 'Flyer', [again]: [elm] });
    await h.settled();
    expect([await linkedIn(makes), await linkedIn(follows)]).toEqual([[null, ['Elm']], [['Elm'], null]]);
  });
});

describe('a name that many records have', () => {
  it('is asked for some at a time, and none is left out or asked twice', async () => {
    const again = await h.field(h.work.base, h.work.tasks, { name: 'Also for', type: 'link', options: { tableId: firms, withReverse: false, single: false } });
    const oak = await h.work.add(firms, { [firm]: 'Oak' });
    // Three in both links, and three in each of them alone.
    for (let nr = 0; nr < 9; nr += 1) await h.work.add(h.work.tasks, { [h.work.name]: `Task ${nr}`, ...(nr < 6 ? { [link]: [oak] } : {}), ...(nr > 2 ? { [again]: [oak] } : {}) });
    await h.work.must('ada', 'PATCH', path(), { fields: [h.work.name, link, again].map((fieldId) => ({ fieldId })) });
    await h.settled();
    follows = await follow();
    const more = await follow({ namesFieldId: copy.of(again), name: 'Another' });
    const { store } = h.work.running.parts;
    const sync = () => readSync(store.db, copy.id)!;
    const waits = () => waitingLooks(store.db, copy.id, 100).looks.length;
    // All at one moment, so the server has no turn between.
    store.transaction(h.clients, { userId: null, via: 'system' }, (stage) => { stage.setCell(own, emptyRecord(stage, own, null).id, ownName, 'Oak', true); }, () => undefined);
    expect(keepUp(store, sync(), sync().namesSeq, 100)?.isAll).toBe(true);
    const steps: number[] = [];
    while (askRecords(store, sync(), 2)) steps.push(waits());
    expect([steps[0], steps.at(-1)]).toEqual([2, 9]);
    await h.settled();
    const [yes, no] = [Array(6).fill(['Oak']), Array(3).fill(null)];
    expect([await linkedIn(follows), await linkedIn(more)]).toEqual([[null, ...yes, ...no], [null, ...no, ...yes]]);
  });
});

describe('a record here that takes only one link', () => {
  const tight = async () => {
    follows = await follow({ makes: true });
    const reverse = h.work.db.prepare("SELECT id FROM fields WHERE table_id = ? AND type = 'link'").get(own)?.['id'];
    await h.work.must('ada', 'PATCH', `${h.tableOf(h.clients, own)}/fields/${reverse}`, { field: { type: 'link', options: { tableId: copy.tableId, single: true } }, acceptLoss: true });
    await h.settled();
  };
  it('stays with the record that has it, and the log says so once', async () => {
    await tight();
    const second = await task('Flyer', elm);
    expect(await linkedIn(follows)).toEqual([['Elm'], null]);
    await h.work.change(second, { [h.work.name]: 'Leaflet' });
    await h.work.must('ada', 'POST', `${path()}/compare`);
    await h.settled();
    expect(await linkedIn(follows)).toEqual([['Elm'], null]);
    const said = (await h.log(copy.id)).filter(({ kind }) => kind === 'namesTaken');
    expect(said).toMatchObject([{ record: { name: 'Leaflet' }, field: { name: 'Client' } }]);
    // As soon as it is free, the next one gets it.
    await h.work.change((await h.rows(h.work.base, h.work.tasks))[0]!.id, { [link]: [] });
    await h.settled();
    expect(await linkedIn(follows)).toEqual([null, ['Elm']]);
  });
});

describe('what leaves the base', () => {
  it('has an ordinary link with all its links, in a restored snapshot as in a copy from a file', async () => {
    follows = await follow({ makes: true });
    const { must, running, db } = h.work;
    const done = async (move: { id: string }) => { await running.parts.moving.settled(); return must('ada', 'GET', `/moves/${move.id}`); };
    const { snapshotId } = await done(await must('ada', 'POST', `/bases/${h.clients}/snapshots`, { name: 'Before' }));
    const { baseId, status } = await done(await must('ada', 'POST', `/bases/${h.clients}/snapshots/${snapshotId}/restore`, {}));
    expect(status).toBe('ready');
    const { tables } = await must('ada', 'GET', `/bases/${baseId}`);
    const tasks = tables.find((table: { name: string }) => table.name === 'Tasks');
    const client = tasks.fields.find((field: { name: string }) => field.name === 'Client');
    const said = async () => (await h.column(baseId, tasks.id, client.id)).map((cell) => (cell as { name: string }[]).map(({ name }) => name));
    expect([tasks.sync, await said()]).toEqual([undefined, [['Elm']]]);
    await h.work.change(elm, { [firm]: 'Fir' }, 'ada', firms);
    await h.settled();
    expect([await said(), await linkedIn(follows)]).toEqual([[['Elm']], [['Fir']]]);
    expect(db.prepare('SELECT count(*) AS n FROM sync_names').get()).toEqual({ n: 1 });
    expect((await done(await must('ada', 'POST', `/bases/${h.clients}/parcel`, {}))).status).toBe('ready');
  });
});

describe('whoever changes what a link follows by', () => {
  it('is told before: for the link itself and for the field that names the records there', async () => {
    follows = await follow();
    const ask = async (table: string, field: string, to: object): Promise<string> => (await h.work.must('ada', 'PATCH', `${h.tableOf(h.clients, table)}/fields/${field}`, { field: to, dryRun: true, acceptLoss: true })).warnings.join(' ');
    expect(await ask(copy.tableId, follows, { type: 'longText', options: { rich: false } })).toMatch(/follows names from another base\. With another type/);
    expect(await ask(own, ownName, { type: 'number', options: { precision: 0 } })).toMatch(/finds the records of this table by this field/);
  });
});
