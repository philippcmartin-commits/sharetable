import { AppError, newId, phrase } from '@sharetable/shared';
import type { Field, Id, ReadAttachment } from '@sharetable/shared';
import { readCell } from '../cells/read.ts';
import type { FileUrl } from '../cells/read.ts';
import { MAX_ITEMS } from '../cells/validate.ts';
import type { FileFolder, SavedFile } from '../files/folder.ts';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { writeAttached } from '../records/attached.ts';
import { openRequest } from '../records/request.ts';
import type { WriteRequest } from '../records/request.ts';
import type { RecordStore } from '../records/store.ts';
import { visibleRecord } from '../records/update.ts';
import { noChange, unknownField } from '../records/values.ts';
import type { UploadSlots } from './slots.ts';
import { uploaderOf, waitingOf } from './waiting.ts';

export interface FileContext {
  store: RecordStore; files: FileFolder; slots: UploadSlots;
  /** From the settings, asked for each upload. */ limits(): { fileBytes: number; storageBytes: number };
}
export interface SentFile { filename: string; content: AsyncIterable<Uint8Array> }
export interface CellPlace { tableId: Id<'table'>; recordId: Id<'record'>; fieldId: Id<'field'> }
type AttachmentId = Id<'attachment'>;

/** Waiting files of one uploader: how many, and their part of the storage. Everybody with the same link to a form is one uploader. */
export const MAX_WAITING_FILES = 100;
const MAX_WAITING_BY_LINK = 1000;
const WAITING_SHARE = 0.1;

/**
 * Takes in a file and adds it to the cell. An upload takes time, so the rights are checked before the first byte and again
 * when it is saved. That is why this takes a way to open a gate: a gate remembers its answers.
 * `file` is called after the first check. If anything fails, no file stays behind.
 */
export async function uploadAttachment(context: FileContext, openGate: () => Gate, place: CellPlace, file: () => Promise<SentFile>, fileUrl: FileUrl): Promise<ReadAttachment> {
  const cellFor = (stage: Stage, gate: Gate): { field: Field; before: AttachmentId[] } => {
    const request = openRequest(stage, gate, place.tableId, ['record.update']);
    const record = visibleRecord(request, place.recordId, ['recordId']);
    const field = fieldForFiles(request, place.fieldId);
    const before = (record.cells[place.fieldId] ?? []) as AttachmentId[];
    if (before.length >= MAX_ITEMS) throw new AppError('invalidValue', phrase('At most {most} files', { most: String(MAX_ITEMS) }));
    return { field, before };
  };
  return receive(context, openGate, place.tableId, cellFor, file, (stage, gate, saved) => {
    const { field, before } = cellFor(stage, gate);
    const id = addRow(stage, gate, saved, place.fieldId, place.recordId);
    stage.setCell(place.tableId, place.recordId, place.fieldId, [...before, id], true);
    return (readCell(field, [id], stage.context, fileUrl) as ReadAttachment[])[0] as ReadAttachment;
  });
}

/**
 * Takes in a file for a record that doesn't exist yet, for example from a form. Whoever uploaded it names its ID in the
 * cell when creating the record (`takeWaiting`). Files nobody asks for are removed after a day.
 */
export async function uploadWaiting(context: FileContext, openGate: () => Gate, place: Omit<CellPlace, 'recordId'>, file: () => Promise<SentFile>): Promise<Omit<ReadAttachment, 'url'>> {
  const check = (stage: Stage, gate: Gate, size = 0): void => {
    fieldForFiles(openRequest(stage, gate, place.tableId, ['record.create']), place.fieldId);
    const uploader = uploaderOf(gate);
    if (uploader === null) throw new AppError('notAllowed', 'Only people can upload a file for later');
    const waiting = waitingOf(stage.db, uploader);
    const most = gate.actor.kind === 'formLink' ? MAX_WAITING_BY_LINK : MAX_WAITING_FILES;
    if (waiting.files >= most || waiting.bytes + size > context.limits().storageBytes * WAITING_SHARE) throw new AppError('tooLarge', 'Too many files are waiting to be saved');
  };
  return receive(context, openGate, place.tableId, check, file, (stage, gate, saved) => {
    check(stage, gate, saved.size);
    return { id: addRow(stage, gate, saved, place.fieldId, null), filename: saved.filename, type: saved.mediaType, size: saved.size };
  });
}

async function receive<T>(
  { store, files, slots, limits }: FileContext, openGate: () => Gate, tableId: Id<'table'>, check: (stage: Stage, gate: Gate) => unknown,
  file: () => Promise<SentFile>, save: (stage: Stage, gate: Gate, saved: SavedFile) => T,
): Promise<T> {
  const first = openGate();
  writeAttached(store, first, tableId, (stage) => { check(stage, first); });
  const { fileBytes, storageBytes } = limits();
  const slot = slots.take(store.db, uploaderOf(first) ?? 'server', fileBytes, storageBytes);
  let stored = 0;
  try {
    const { filename, content } = await file();
    const saved = await files.save(content, filename, slot.maxBytes);
    try {
      const gate = openGate();
      const answer = writeAttached(store, gate, tableId, (stage) => save(stage, gate, saved));
      stored = saved.size;
      return answer;
    } catch (error) {
      // If Windows holds the file right now, the hourly job removes it.
      await files.remove(saved.storageName).catch(() => undefined);
      throw error;
    }
  } finally { slot.done(stored); }
}

function fieldForFiles({ stage, sight, table }: WriteRequest, fieldId: Id<'field'>): Field {
  const field = stage.schema.fields.get(fieldId);
  const access = field?.tableId === table.id ? sight.field(table.id, fieldId) : 'hidden';
  if (!field || access === 'hidden') throw unknownField(['fieldId']);
  if (access !== 'editable') throw noChange(['fieldId']);
  if (field.type !== 'attachment') throw new AppError('invalidRequest', 'This field takes no files', { path: ['fieldId'] });
  return field;
}
function addRow(stage: Stage, gate: Gate, file: SavedFile, fieldId: Id<'field'>, recordId: Id<'record'> | null): AttachmentId {
  const id = newId('attachment');
  prepared(stage.db, `INSERT INTO attachments (id, record_id, field_id, storage_name, filename, media_type, size, sha256, uploaded_by, uploaded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, recordId, fieldId, file.storageName, file.filename, file.mediaType, file.size, file.sha256, uploaderOf(gate) ?? gate.cause.userId, stage.now);
  return id;
}
