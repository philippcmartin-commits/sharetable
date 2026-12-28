import { once } from 'node:events';
import { AppError } from '@sharetable/shared';
import type { ExportState, Id } from '@sharetable/shared';
import type { OpenFile } from '../attachments/read.ts';
import type { FileFolder } from '../files/folder.ts';
import { doorQuery } from '../gate.ts';
import type { Gate } from '../gate.ts';
import type { RecordStore } from '../records/store.ts';
import { mayExport, rightsOn } from './rights.ts';
import { findOwn } from './rows.ts';
import type { StoredExport } from './rows.ts';

export interface ExportPlace { tableId: Id<'table'>; exportId: Id<'export'> }
const unknownExport = (): AppError => new AppError('notFound', 'This export does not exist', { path: ['exportId'] });

export function readExportState(store: RecordStore, gate: Gate, place: ExportPlace): ExportState {
  const { id, status, filename, records, size, problem, expiresAt } = ownExport(store, gate, place);
  return { id, status, filename, records, size, problem, expiresAt };
}

/** Opens the file for the person who asked for it, with today's rights. */
export async function readExport({ store, files }: { store: RecordStore; files: FileFolder }, gate: Gate, place: ExportPlace): Promise<OpenFile> {
  const { status, storageName, filename, size } = ownExport(store, gate, place);
  if (status === 'running') throw new AppError('conflict', 'This export is still being written');
  if (storageName === null) throw unknownExport();
  const stream = files.read(storageName);
  try { await once(stream, 'open'); } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') throw unknownExport();
    throw error;
  }
  return { stream, filename, mediaType: 'text/csv', size: size ?? 0 };
}

/** Unknown, expired, someone else's, and one that shows more than the person may see today: all answer the same. */
function ownExport(store: RecordStore, gate: Gate, { tableId, exportId }: ExportPlace): StoredExport {
  return store.read(tableId, (stage) => {
    const { userId } = mayExport(stage, gate, tableId);
    const found = findOwn(store.db, { exportId, tableId, userId, door: doorQuery(gate.door) }, new Date(store.nowMs).toISOString());
    if (!found || (found.status === 'ready' && rightsOn(stage, gate, tableId, found.fieldIds) !== found.rights)) throw unknownExport();
    return found;
  });
}
