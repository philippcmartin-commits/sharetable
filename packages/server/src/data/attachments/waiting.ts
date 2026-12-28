import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import type { Gate } from '../gate.ts';
import { prepared } from '../memory/statements.ts';

/** Who may use a waiting file: the person, or everyone with the same form link. null: nobody, for automations and the system. */
export function uploaderOf({ actor }: Pick<Gate, 'actor'>): string | null {
  if (actor.kind === 'formLink') return actor.formLinkId;
  return actor.kind === 'user' || actor.kind === 'token' ? actor.userId : null;
}

/**
 * Gives a waiting file to the record that is being saved. Its ID is the secret: random, only told to whoever uploaded it, and useful once.
 * false: there is none for this field from this uploader.
 */
export function takeWaiting(db: Database, file: { id: string; recordId: Id<'record'>; fieldId: Id<'field'>; uploader: string | null }): boolean {
  return Number(prepared(db, 'UPDATE attachments SET record_id = ? WHERE id = ? AND record_id IS NULL AND field_id = ? AND uploaded_by = ?')
    .run(file.recordId, file.id, file.fieldId, file.uploader).changes) === 1;
}

/** Whether `takeWaiting` would find it. */
export const waitsFor = (db: Database, { id, fieldId, gate }: { id: string; fieldId: Id<'field'>; gate: Pick<Gate, 'actor'> }): boolean =>
  prepared(db, 'SELECT 1 FROM attachments WHERE id = ? AND record_id IS NULL AND field_id = ? AND uploaded_by = ?').get(id, fieldId, uploaderOf(gate)) !== undefined;

export function waitingOf(db: Database, uploader: string): { files: number; bytes: number } {
  const row = prepared(db, 'SELECT count(*) AS files, coalesce(sum(size), 0) AS bytes FROM attachments WHERE record_id IS NULL AND uploaded_by = ?').get(uploader);
  return { files: Number(row?.['files']), bytes: Number(row?.['bytes']) };
}
