import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { uploadAttachment } from '../../src/data/attachments/upload.ts';
import type { SentFile } from '../../src/data/attachments/upload.ts';
import { UPLOADS_AT_ONCE } from '../../src/data/attachments/slots.ts';
import { deleteRecords } from '../../src/data/records/write.ts';
import { eventsAfter, gate, lastSeq, p, refusal, t, tables, users, where } from '../records/fixture.ts';
import { PNG, fileWorld, may, parts, sent } from './fixture.ts';
import type { FileWorld } from './fixture.ts';

const { projects } = tables;
const withHouse = () => { const w = fileWorld(); const [house = 'recX', garden = 'recX'] = w.create(projects, { [p.name]: 'House' }, { [p.name]: 'Garden' }); return { w, house, garden } as const; };
/** Nothing of a refused upload may be left. */
const nothingLeft = (w: FileWorld) => { expect(w.onDisk()).toEqual([]); expect(w.rows()).toEqual([]); };
const never = async (): Promise<SentFile> => { throw new Error('the upload was taken in'); };

describe('an upload', () => {
  it('ends up in the cell, with a normal event and "last modified"', async () => {
    const { w, house } = withHouse();
    const before = lastSeq(w.db);
    w.clock.ms += 1000;
    const answer = await uploadAttachment(w.context, () => gate({ userId: users.ben }), { tableId: projects, recordId: house, fieldId: p.files }, sent('../../etc/Plan.png', PNG.slice(0, 5), PNG.slice(5)), (id) => `/files/${id}`);
    expect(answer).toEqual({ id: answer.id, filename: 'Plan.png', type: 'image/png', size: PNG.length, url: `/files/${answer.id}` });
    const second = await w.upload(house);
    expect(w.get(projects, house)).toMatchObject({ revision: 3, modifiedAt: '2026-12-25T10:00:01.000Z', cells: { [p.files]: [answer.id, second] } });
    expect(eventsAfter(w.db, before)[0]).toMatchObject({ kind: 'recordUpdated', id: house, revision: 2, cause: { userId: users.ben }, changes: { [p.files]: { from: null, to: [answer.id] }, [p.modifiedBy]: { to: users.ben } } });
    expect(w.rows().find((row) => row['id'] === answer.id)).toMatchObject({ record_id: house, field_id: p.files, uploaded_by: users.ben, unused_since: null });
    expect(await w.read(house, answer.id)).toBe(PNG);
    expect(w.onDisk()).toHaveLength(2);
    expect(w.onDisk().join()).not.toContain(answer.id);
  });
  it('is named by its content, so HTML called .png is not an image', async () => {
    const { w, house } = withHouse();
    await w.upload(house, sent('photo.png', '<html><script>alert(1)</script>'));
    await w.upload(house, sent('C:\\x\\..\\logo.png', '<svg onload="x">'));
    expect(w.rows().map((row) => [row['filename'], row['media_type']]).sort()).toEqual([['logo.png', 'image/svg+xml'], ['photo.png', 'text/html']]);
  });
  it.each([
    ['a table out of reach', { permissions: may() }, 'notFound'], ['a role that only reads', { permissions: may('record.read') }, 'notAllowed'], ['reading access', { readOnly: true }, 'notAllowed'],
    ['a hidden record', { rows: { [projects]: [where(p.name, 'is', 'Garden')] } }, 'notFound'], ['a record outside the page', { doors: { [projects]: where(p.name, 'is', 'Garden') } }, 'notFound'],
    ['a hidden field', { fields: { [p.files]: 'hidden' } }, 'notFound'], ['a field that is only readable', { fields: { [p.files]: 'readOnly' } }, 'notAllowed'],
  ] as const)('to %s is refused before the first byte', async (_, rights, code) => {
    const { w, house } = withHouse();
    await expect(w.upload(house, never, () => gate(rights as Parameters<typeof gate>[0]))).rejects.toEqual(refusal(code));
  });
  it('to no such record, one in the trash, another type of field or a field of another table is refused before the first byte', async () => {
    const { w, house, garden } = withHouse();
    deleteRecords(w.store, w.all, { tableId: projects, ids: [garden] });
    await expect(w.upload(garden, never)).rejects.toEqual(refusal('notFound', 'recordId'));
    await expect(w.upload(newId('record'), never)).rejects.toEqual(refusal('notFound', 'recordId'));
    await expect(w.upload(house, never, undefined, p.name)).rejects.toEqual(refusal('invalidRequest', 'fieldId'));
    for (const field of [t.title, newId('field')]) await expect(w.upload(house, never, undefined, field)).rejects.toEqual(refusal('notFound', 'fieldId'));
  });
  it('is thrown away if the rights, the record or the field are gone when it is complete', async () => {
    const { w, house } = withHouse();
    let rights: Parameters<typeof gate>[0] = {};
    const takenAway = (change: () => void) => async () => ({ filename: 'a.png', content: (async function* slow() { yield* parts(PNG); change(); yield* parts('more'); })() });
    const upload = (change: () => void) => { rights = {}; return w.upload(house, takenAway(change), () => gate(rights)); };
    await expect(upload(() => { rights = { permissions: may('record.read') }; })).rejects.toEqual(refusal('notAllowed'));
    await expect(upload(() => { rights = { fields: { [p.files]: 'hidden' } }; })).rejects.toEqual(refusal('notFound'));
    await expect(upload(() => { rights = { rows: { [projects]: [] } }; })).rejects.toEqual(refusal('notFound'));
    await expect(upload(() => { deleteRecords(w.store, w.all, { tableId: projects, ids: [house] }); })).rejects.toEqual(refusal('notFound'));
    nothingLeft(w);
  });
  it('keeps what others added to the cell in the meantime', async () => {
    const { w, house } = withHouse();
    let other = 'attX';
    const mine = await w.upload(house, async () => { other = await w.upload(house); return sent()(); });
    expect(w.cell(projects, house, p.files)).toEqual([other, mine]);
  });
  it('leaves nothing behind when it breaks off, is too large or can\'t be saved', async () => {
    const { w, house } = withHouse();
    await expect(w.upload(house, async () => ({ filename: 'a', content: (async function* broken() { yield* parts(PNG); throw new Error('gone'); })() }))).rejects.toThrow('gone');
    await expect(w.upload(house, sent('a', 'x'.repeat(600), 'x'.repeat(401)))).rejects.toEqual(refusal('tooLarge'));
    w.db.exec("CREATE TRIGGER broken BEFORE INSERT ON events BEGIN SELECT RAISE(ABORT, 'disk'); END");
    await expect(w.upload(house)).rejects.toThrow('disk');
    nothingLeft(w);
    expect(w.cell(projects, house, p.files)).toBeNull();
    w.db.exec('DROP TRIGGER broken');
    await w.upload(house, sent('a', 'x'.repeat(1000)));
  });
});

describe('the storage', () => {
  it('never gets fuller than allowed, also with several uploads at once', async () => {
    const { w, house } = withHouse();
    w.limits.storageBytes = 1500;
    await w.upload(house, sent('a', 'x'.repeat(900)));
    await expect(w.upload(house, sent('a', 'x'.repeat(601)))).rejects.toEqual(refusal('tooLarge'));
    const both = await Promise.allSettled([w.upload(house, sent('a', 'x'.repeat(400))), w.upload(house, sent('a', 'x'.repeat(400)))]);
    expect(both.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
    await w.upload(house, sent('a', 'x'.repeat(200)));
    await expect(w.upload(house, never)).rejects.toEqual(refusal('tooLarge'));
    expect(w.onDisk()).toHaveLength(3);
  });
  it('takes a limited number of uploads of one person at the same time', async () => {
    const { w, house } = withHouse();
    let finish = () => {};
    const held = new Promise<void>((resolve) => { finish = resolve; });
    const open = Array.from({ length: UPLOADS_AT_ONCE }, () => w.upload(house, async () => { await held; return sent()(); }));
    await expect(w.upload(house, never)).rejects.toEqual(refusal('tooManyRequests'));
    await w.upload(house, sent(), () => gate({ userId: users.ben }));
    finish();
    await Promise.all(open);
    await w.upload(house);
  });
});
