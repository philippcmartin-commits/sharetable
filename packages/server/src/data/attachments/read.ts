import { once } from 'node:events';
import type { Readable } from 'node:stream';
import { AppError } from '@sharetable/shared';
import type { Id } from '@sharetable/shared';
import { itemsOf, shownField } from '../cells/context.ts';
import type { Gate } from '../gate.ts';
import { prepared } from '../memory/statements.ts';
import { Eyes } from '../query/eyes.ts';
import { visibleRow } from '../query/read.ts';
import { unknownTable } from '../records/request.ts';
import { unknownField } from '../records/values.ts';
import type { CellPlace, FileContext } from './upload.ts';

export interface OpenFile { stream: Readable; filename: string; mediaType: string; size: number }

/**
 * Opens a file through its record and field, with today's rights. It must be in the cell as this person sees it: a file someone took out
 * is not handed out any more. The field can also be a lookup of files, whose own field the person may not be able to open.
 */
export async function readAttachment({ store, files }: Pick<FileContext, 'store' | 'files'>, gate: Gate, place: CellPlace & { attachmentId: Id<'attachment'> }): Promise<OpenFile> {
  const { tableId, recordId, fieldId, attachmentId } = place;
  if (gate.table(tableId).permissions.size === 0) throw unknownTable();
  const row = store.read(tableId, (stage) => {
    const eyes = new Eyes(stage, gate);
    const record = visibleRow(eyes, tableId, recordId);
    const field = stage.schema.fields.get(fieldId);
    if (field?.tableId !== tableId || (eyes.access(tableId).fields.get(fieldId) ?? 'hidden') === 'hidden') throw unknownField(['fieldId']);
    const from = shownField(field, stage.context);
    if (from && (gate.table(tableId).withoutFiles || gate.table(from.tableId).withoutFiles)) throw new AppError('notAllowed', 'This token may not open files here');
    if (from?.type !== 'attachment' || !itemsOf(field, eyes.see(record, field)).includes(attachmentId)) return undefined;
    const own = field.type === 'attachment' ? recordId : null;
    return prepared(stage.db, 'SELECT storage_name, filename, media_type, size FROM attachments WHERE id = ?1 AND field_id = ?2 AND record_id = coalesce(?3, record_id)').get(attachmentId, from.id, own);
  });
  if (!row) throw new AppError('notFound', 'This file does not exist', { path: ['attachmentId'] });
  const stream = files.read(String(row['storage_name']));
  // Until it is open, the answer can still become an error.
  await once(stream, 'open');
  return { stream, filename: String(row['filename']), mediaType: String(row['media_type']), size: Number(row['size']) };
}
