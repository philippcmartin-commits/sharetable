import { AppError, ROUTES } from '@sharetable/shared';
import type { Id, ScriptCalls } from '@sharetable/shared';
import { readAttachment } from '../../../data/attachments/read.ts';
import type { FileFolder } from '../../../data/files/folder.ts';
import type { Gate } from '../../../data/gate.ts';
import type { RecordStore } from '../../../data/records/store.ts';
import { FetchFailure } from './failure.ts';

export interface OwnFiles { store: RecordStore; files: FileFolder; gate: Gate; /** Where the server is reached. */ address: string }
const PLACE = new RegExp(`^${ROUTES.readAttachment.path.replace(/:(\w+)/g, '(?<$1>[A-Za-z0-9]+)')}$`);

/**
 * The address of a file in a record leads to this server and needs a login, which a script doesn't have. So it is answered from the disk, with
 * the rights of the automation (decision 016). null: this is no such address.
 */
export async function ownFile(url: URL, method: string, { store, files, gate, address }: OwnFiles, most: number): Promise<ScriptCalls['fetch']['answer'] | null> {
  const place = url.origin === URL.parse(address)?.origin ? PLACE.exec(url.pathname)?.groups : undefined;
  if (!place || method !== 'GET') return null;
  const { baseId, tableId, recordId, fieldId, attachmentId } = place;
  try {
    if (gate.actor.kind === 'automation' && gate.actor.baseId !== baseId) throw new AppError('notFound', 'This file does not exist');
    const { stream, mediaType, size } = await readAttachment({ store, files }, gate, {
      tableId: tableId as Id<'table'>, recordId: recordId as Id<'record'>, fieldId: fieldId as Id<'field'>, attachmentId: attachmentId as Id<'attachment'>,
    });
    if (size > most) { stream.destroy(); throw new FetchFailure(`This file is larger than ${most / 1_000_000} MB, the most a script can load at once.`); }
    const parts: Buffer[] = [];
    for await (const part of stream as AsyncIterable<Buffer>) parts.push(part);
    const headers: [string, string][] = [['content-type', mediaType], ['content-length', String(size)]];
    return { status: 200, statusText: 'OK', url: url.href, redirected: false, headers, bodyBase64: Buffer.concat(parts).toString('base64') };
  } catch (error) {
    // The base, table, record or field in the address can be gone, too. It is one answer for all of them.
    if (error instanceof AppError && error.code === 'notFound') throw new FetchFailure('This file does not exist any more, or it is not in this record.');
    throw error;
  }
}
