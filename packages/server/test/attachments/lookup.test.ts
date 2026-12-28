import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import type { Id } from '@sharetable/shared';
import { readAttachment } from '../../src/data/attachments/read.ts';
import { UploadSlots } from '../../src/data/attachments/slots.ts';
import { uploadAttachment } from '../../src/data/attachments/upload.ts';
import { FileFolder } from '../../src/data/files/folder.ts';
import { StorageUse } from '../../src/data/files/storage.ts';
import { is } from '../access/world.ts';
import { input, workshop } from '../structure/workshop.ts';
import { PNG, sent } from './fixture.ts';

type FieldId = Id<'field'>;
const root = mkdtempSync(join(tmpdir(), 'sharetable-lookup-'));
afterAll(() => { rmSync(root, { recursive: true, force: true }); });

it('a lookup hands out the files it shows, also when their own field or table is closed, but not those of hidden records', async () => {
  const w = workshop();
  const clients = w.table('Clients', input('Name', 'text'), input('Logo', 'attachment'));
  const projects = w.table('Projects', input('Title', 'text'), input('Client', 'link', { tableId: clients.id }));
  const [name, logo, title, link] = [...clients.fieldIds, ...projects.fieldIds] as [FieldId, FieldId, FieldId, FieldId];
  const [acme, bolt] = [w.add(clients.id, { [name]: 'Acme' }), w.add(clients.id, { [name]: 'Bolt' })];
  const context = { store: w.store, files: new FileFolder(root), slots: new UploadSlots(new StorageUse()), limits: () => ({ fileBytes: 1000, storageBytes: 100_000 }) };
  const upload = async (recordId: Id<'record'>) => (await uploadAttachment(context, () => w.as().gate, { tableId: clients.id, recordId, fieldId: logo }, sent(), String)).id;
  const [first, second] = [await upload(acme), await upload(bolt)];
  const site = w.add(projects.id, { [title]: 'Site', [link]: [acme] });
  const logos = w.field(projects.id, input('Logos', 'lookup', { linkFieldId: link, targetFieldId: logo, filter: null })).id;
  const reader = w.user();
  w.grant(reader, w.base, 'viewer');
  const read = async (attachmentId: Id<'attachment'>, fieldId = logos) => {
    const { stream } = await readAttachment(context, w.as(reader).gate, { tableId: projects.id, recordId: site, fieldId, attachmentId });
    return Buffer.concat(await stream.toArray()).toString('latin1');
  };
  w.fieldRule(reader, logo, 'hidden');
  expect(await read(first)).toBe(PNG);
  await expect(read(second)).rejects.toMatchObject({ code: 'notFound' });
  await expect(read(first, link)).rejects.toMatchObject({ code: 'notFound' });
  w.recordRule(reader, { id: clients.id }, is(name, 'Bolt'));
  await expect(read(first)).rejects.toMatchObject({ code: 'notFound' });
});
