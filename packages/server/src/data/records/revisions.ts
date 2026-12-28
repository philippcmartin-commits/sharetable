import { AppError } from '@sharetable/shared';
import type { CellChange, Id, StoredRecord } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import type { Sight } from './sight.ts';
import type { Path } from './values.ts';

interface Asking { stage: Stage; gate: Gate; sight: Sight }

/** Refuses if one of these fields changed after the revision the person saw. */
export function refuseIfChanged(asking: Asking, record: StoredRecord, revision: number, fieldIds: readonly Id<'field'>[], path: Path): void {
  if (record.revision === revision) return;
  // A higher number than ours comes from before a backup was restored.
  if (revision > record.revision || !historyReaches(asking.stage, record.id, revision) || changedSince(asking, record.id, revision, fieldIds)) {
    throw new AppError('conflict', 'This was changed by someone else in the meantime', { path });
  }
}
function changedSince({ stage, gate, sight }: Asking, id: Id<'record'>, revision: number, fieldIds: readonly Id<'field'>[]): boolean {
  /** Only links the person can't see came or went. Saving keeps those, and a refusal would tell of them. */
  const isHidden = (fieldId: Id<'field'>, change: CellChange): boolean => {
    const field = stage.schema.fields.get(fieldId);
    if (field?.type !== 'link' || !('added' in change) || gate.asLinks(field.options.tableId)?.recordFilters === null) return false;
    return ![...change.added, ...change.removed].some((one) => { const linked = stage.record(field.options.tableId, one); return linked !== undefined && sight.link(linked); });
  };
  return prepared(stage.db, 'SELECT changes FROM events WHERE record_id = ? AND revision > ?').all(id, revision)
    .some((row) => {
      const changes = JSON.parse(String(row['changes'])) as Record<string, CellChange>;
      return fieldIds.some((fieldId) => { const change = changes[fieldId]; return change !== undefined && !isHidden(fieldId, change); });
    });
}
/**
 * Old events are removed after a while, the oldest first. Without them nobody can say what changed, and refusing is the safe answer.
 * Only events that raise the revision count. A later comment or a result that changed with the time has the same revision
 * and would hide that the change before it is gone.
 */
const historyReaches = (stage: Stage, id: Id<'record'>, revision: number): boolean =>
  prepared(stage.db, "SELECT 1 FROM events WHERE record_id = ? AND revision <= ? AND kind LIKE 'record%' AND json_extract(cause, '$.via') <> 'clock' LIMIT 1").get(id, revision + 1) !== undefined;
