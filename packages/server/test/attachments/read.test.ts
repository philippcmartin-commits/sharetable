import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { newId } from '@sharetable/shared';
import { readAttachment } from '../../src/data/attachments/read.ts';
import { deleteRecords, restoreRecords } from '../../src/data/records/write.ts';
import { gate, p, refusal, t, tables, where } from '../records/fixture.ts';
import { PNG, fileWorld, may } from './fixture.ts';

const { projects, tasks } = tables;
const missing = refusal('notFound');
async function withFile() {
  const w = fileWorld();
  const [house = 'recX', garden = 'recX'] = w.create(projects, { [p.name]: 'House' }, { [p.name]: 'Garden' });
  return { w, house, garden, file: await w.upload(house) } as const;
}

it('a file is handed out with reading rights to its record and field, and nothing less', async () => {
  const { w, house, file } = await withFile();
  expect(await w.read(house, file, gate({ readOnly: true, permissions: may('record.read'), fields: { [p.files]: 'readOnly' } }))).toBe(PNG);
  for (const rights of [
    { fields: { [p.files]: 'hidden' } }, { rows: { [projects]: [where(p.name, 'is', 'Garden')] } }, { doors: { [projects]: where(p.name, 'is', 'Garden') } }, { permissions: may() }, { permissions: may('record.create', 'record.update') },
  ] as const) await expect(w.read(house, file, gate(rights as Parameters<typeof gate>[0]))).rejects.toEqual(missing);
});
it('someone else\'s file does not come through another record, field or table', async () => {
  const { w, house, garden, file } = await withFile();
  const [task = 'recX'] = w.create(tasks, { [t.title]: 'A' });
  await w.upload(garden);
  await expect(w.read(garden, file)).rejects.toEqual(refusal('notFound', 'attachmentId'));
  await expect(w.read(house, file, w.all, p.name)).rejects.toEqual(refusal('notFound', 'attachmentId'));
  await expect(w.read(house, file, w.all, t.title)).rejects.toEqual(refusal('notFound', 'fieldId'));
  await expect(w.read(task, file, w.all, p.files, tasks)).rejects.toEqual(refusal('notFound', 'fieldId'));
  await expect(w.read(house, file, w.all, p.files, tasks)).rejects.toEqual(refusal('notFound', 'recordId'));
  await expect(w.read(house, newId('attachment'))).rejects.toEqual(refusal('notFound', 'attachmentId'));
  // Even a cell that names a foreign file by mistake does not open it.
  w.store.transaction(w.store.memory.baseOf(projects) ?? 'appX', w.all.cause, (stage) => { stage.setCell(projects, garden, p.files, [file], true); }, () => undefined);
  await expect(w.read(garden, file)).rejects.toEqual(refusal('notFound', 'attachmentId'));
});
it('a file that was taken out, or whose record is in the trash, is not handed out until it is back', async () => {
  const { w, house, file } = await withFile();
  w.update(projects, house, { [p.files]: null });
  await expect(w.read(house, file)).rejects.toEqual(missing);
  w.update(projects, house, { [p.files]: [file] });
  deleteRecords(w.store, w.all, { tableId: projects, ids: [house] });
  await expect(w.read(house, file)).rejects.toEqual(missing);
  restoreRecords(w.store, w.all, { tableId: projects, ids: [house] });
  expect(await w.read(house, file)).toBe(PNG);
});
it('a file missing on the disk is an error before anything is sent', async () => {
  const { w, house, file } = await withFile();
  const name = String(w.rows()[0]?.['storage_name']);
  rmSync(join(w.root, name.slice(0, 2), name));
  await expect(readAttachment(w.context, w.all, { tableId: projects, recordId: house, fieldId: p.files, attachmentId: file })).rejects.toMatchObject({ code: 'ENOENT' });
});
