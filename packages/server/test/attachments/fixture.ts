import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';
import type { Id, Permission } from '@sharetable/shared';
import { readAttachment } from '../../src/data/attachments/read.ts';
import { UploadSlots } from '../../src/data/attachments/slots.ts';
import { uploadAttachment, uploadWaiting } from '../../src/data/attachments/upload.ts';
import type { FileContext, SentFile } from '../../src/data/attachments/upload.ts';
import { FileFolder } from '../../src/data/files/folder.ts';
import { StorageUse } from '../../src/data/files/storage.ts';
import type { Gate } from '../../src/data/gate.ts';
import { p, tables, world } from '../records/fixture.ts';
import type { World } from '../records/fixture.ts';

const roots: string[] = [];
afterAll(() => { for (const root of roots) rmSync(root, { recursive: true, force: true }); });

export const PNG = '\x89PNG\r\n\x1a\nrest of the picture';
export const bytes = (text: string): Buffer => Buffer.from(text, 'latin1');
export async function* parts(...content: string[]): AsyncGenerator<Uint8Array> { for (const part of content) yield bytes(part); }
export const sent = (filename = 'a.png', ...content: string[]) => async (): Promise<SentFile> => ({ filename, content: parts(...(content.length > 0 ? content : [PNG])) });

export interface FileWorld extends World {
  context: FileContext; limits: { fileBytes: number; storageBytes: number }; root: string;
  /** Files on the disk. */ onDisk(): string[];
  rows(): Record<string, unknown>[];
  upload(recordId: Id<'record'>, file?: () => Promise<SentFile>, openGate?: () => Gate, fieldId?: Id<'field'>): Promise<Id<'attachment'>>;
  wait(file?: () => Promise<SentFile>, openGate?: () => Gate): Promise<Id<'attachment'>>;
  /** Content of the file. */ read(recordId: Id<'record'>, attachmentId: Id<'attachment'>, gate?: Gate, fieldId?: Id<'field'>, tableId?: Id<'table'>): Promise<string>;
}
export function fileWorld(): FileWorld {
  const w = world();
  const root = mkdtempSync(join(tmpdir(), 'sharetable-attachments-'));
  roots.push(root);
  const limits = { fileBytes: 1000, storageBytes: 100_000 };
  const context: FileContext = { store: w.store, files: new FileFolder(root), slots: new UploadSlots(new StorageUse()), limits: () => limits };
  const all = () => w.all;
  return {
    ...w, context, limits, root,
    onDisk: () => readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => entry.name),
    rows: () => w.db.prepare('SELECT * FROM attachments ORDER BY uploaded_at, id').all(),
    upload: async (recordId, file = sent(), openGate = all, fieldId = p.files) => (await uploadAttachment(context, openGate, { tableId: tables.projects, recordId, fieldId }, file, (id) => `/files/${id}`)).id,
    wait: async (file = sent(), openGate = all) => (await uploadWaiting(context, openGate, { tableId: tables.projects, fieldId: p.files }, file)).id,
    async read(recordId, attachmentId, gate = w.all, fieldId = p.files, tableId = tables.projects) {
      const { stream } = await readAttachment(context, gate, { tableId, recordId, fieldId, attachmentId });
      return Buffer.concat(await stream.toArray()).toString('latin1');
    },
  };
}
export const may = (...permissions: Permission[]) => ({ [tables.projects]: permissions });
