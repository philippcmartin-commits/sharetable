import { describe, expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import type { Actor, Id } from '@sharetable/shared';
import { MAX_WAITING_FILES } from '../../src/data/attachments/upload.ts';
import type { SentFile } from '../../src/data/attachments/upload.ts';
import type { Gate } from '../../src/data/gate.ts';
import { createRecords } from '../../src/data/records/write.ts';
import { gate, p, refusal, tables, users } from '../records/fixture.ts';
import { PNG, fileWorld, may, sent } from './fixture.ts';

const { projects } = tables;
const never = async (): Promise<SentFile> => { throw new Error('the upload was taken in'); };
/** A visitor: creates one record, sees none. */
const form = (formLinkId: Id<'formLink'>): Gate => gate({ userId: null, actor: { kind: 'formLink', formLinkId, formId: newId('page') }, permissions: may('record.create'), cause: { userId: null, via: 'form' } });

describe('a file for a record that does not exist yet', () => {
  it('gets into the record that is created with it, for a person and for a form', async () => {
    const w = fileWorld();
    const link = form(newId('formLink'));
    for (const one of [w.all, link]) {
      const file = await w.wait(sent('CV.pdf', '%PDF-1'), () => one);
      expect(w.rows().find((row) => row['id'] === file)).toMatchObject({ record_id: null });
      const { records: [created] } = createRecords(w.store, one, { tableId: projects, records: [{ fields: { [p.files]: [{ id: file }] } }] });
      expect(w.rows().find((row) => row['id'] === file)).toMatchObject({ record_id: created?.id, uploaded_by: one === link ? expect.stringMatching(/^fln/) : users.ada });
      expect(await w.read(created?.id ?? 'recX', file)).toBe('%PDF-1');
    }
  });
  it('works once, for this uploader and this field only', async () => {
    const w = fileWorld();
    const link = form(newId('formLink'));
    const file = await w.wait(sent(), () => link);
    const create = (by: Gate, ...records: { fields: Record<string, unknown> }[]) => () => createRecords(w.store, by, { tableId: projects, records });
    const cell = { fields: { [p.files]: [file] } };
    for (const other of [w.all, form(newId('formLink')), gate({ userId: null, actor: { kind: 'automation' } as Actor })]) expect(create(other, cell)).toThrow(refusal('notFound', 'records', 0, 'fields', p.files) as Error);
    expect(create(link, cell, cell), 'twice in one request').toThrow(refusal('notFound', 'records', 1, 'fields', p.files) as Error);
    w.db.prepare('UPDATE attachments SET field_id = ?').run(p.name);
    expect(create(link, cell)).toThrow(refusal('notFound') as Error);
    w.db.prepare('UPDATE attachments SET field_id = ?').run(p.files);
    expect(w.rows()[0], 'a refused request takes nothing').toMatchObject({ record_id: null });
    create(link, cell)();
    expect(create(link, cell)).toThrow(refusal('notFound') as Error);
  });
  it('is not readable before, not even for its uploader', async () => {
    const w = fileWorld();
    const [house = 'recX'] = w.create(projects, {});
    const file = await w.wait();
    await expect(w.read(house, file)).rejects.toEqual(refusal('notFound'));
  });
  it.each([
    ['no right to create', { permissions: may('record.read', 'record.update') }, 'notAllowed'], ['a table out of reach', { permissions: may() }, 'notFound'], ['reading access', { readOnly: true }, 'notAllowed'],
    ['a hidden field', { fields: { [p.files]: 'hidden' } }, 'notFound'], ['a readable field', { fields: { [p.files]: 'readOnly' } }, 'notAllowed'], ['an automation', { actor: { kind: 'automation' } as Actor }, 'notAllowed'],
  ] as const)('is refused before the first byte with %s', async (_, rights, code) => {
    await expect(fileWorld().wait(never, () => gate(rights as Parameters<typeof gate>[0]))).rejects.toEqual(refusal(code));
  });
  it('has a small part of the storage, counted per uploader', async () => {
    const w = fileWorld();
    w.limits.storageBytes = 5000;
    await w.wait(sent('a', 'x'.repeat(300)));
    await expect(w.wait(sent('a', 'x'.repeat(201)))).rejects.toEqual(refusal('tooLarge'));
    const both = await Promise.allSettled([w.wait(sent('a', 'x'.repeat(150))), w.wait(sent('a', 'x'.repeat(150)))]);
    expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    await w.wait(sent('a', PNG), () => gate({ userId: users.ben }));
    expect(w.onDisk()).toHaveLength(3);
  });
  it('is refused when too many are waiting already', async () => {
    const w = fileWorld();
    await w.wait(sent('a', 'x'));
    // The others only as rows, because writing a hundred files takes long.
    const copy = w.db.prepare("INSERT INTO attachments (id, field_id, storage_name, filename, media_type, size, sha256, uploaded_by, uploaded_at) SELECT ?, field_id, ?, filename, media_type, size, sha256, uploaded_by, uploaded_at FROM attachments LIMIT 1");
    for (let count = 2; count < MAX_WAITING_FILES; count += 1) copy.run(`att${String(count).padStart(14, '0')}`, String(count).padStart(64, '0'));
    await w.wait(sent('a', 'x'));
    await expect(w.wait(never)).rejects.toEqual(refusal('tooLarge'));
    createRecords(w.store, w.all, { tableId: projects, records: [{ fields: { [p.files]: [w.rows()[0]?.['id']] } }] });
    await w.wait();
  });
});
