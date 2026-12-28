import { AppError } from '@sharetable/shared';
import type { Field, FieldDefault, Id, StoredCell } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { dayOf } from '../../time/zones.ts';
import { validateCell } from '../cells/validate.ts';
import type { Reading } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import type { WriteRequest } from './request.ts';
import type { Cells } from './values.ts';

type UserId = Id<'user'>;
const hasAccount = (db: Database, id: string): boolean => prepared(db, "SELECT 1 FROM users WHERE id = ? AND status <> 'removed'").get(id) !== undefined;

/** Without people whose account is gone. They stay in the row and count again if the account comes back. undefined: nothing is left. */
export function standingDefault(db: Database, field: Field, stored: FieldDefault | undefined): FieldDefault | undefined {
  if (stored?.is !== 'value' || (field.type !== 'singleUser' && field.type !== 'multiUser')) return stored;
  const all = [stored.value].flat() as UserId[];
  const left = all.filter((id) => hasAccount(db, id));
  if (left.length === all.length) return stored;
  return left.length > 0 ? { is: 'value', value: left } : undefined;
}

/** What a default value means for a record that is made now. null: nothing. `maker` null: no person makes it. */
export function defaultCell({ db, nowMs, schema }: Pick<Reading, 'db' | 'nowMs' | 'schema'>, field: Field, stored: FieldDefault | undefined, maker: UserId | null): StoredCell {
  const found = standingDefault(db, field, stored);
  if (!found) return null;
  if (found.is === 'now') return field.type === 'date' ? dayOf(nowMs, schema.timeZone) : new Date(nowMs).toISOString();
  if (found.is === 'maker') return maker && field.type === 'multiUser' ? [maker] : maker;
  try { return validateCell(field, found.value); } catch (error) {
    // Whoever makes the record can't do anything about it, so it must not stop them.
    if (error instanceof AppError) return null;
    throw error;
  }
}

/** The same for every record of a request. */
const worked = new WeakMap<WriteRequest, Cells>();
/**
 * What the new record has besides what was sent for it. A field that was sent stays as it was sent, also empty. No right is asked: whoever chose
 * the default decided this for every new record, and whoever makes one may neither see nor change the field. So nothing here may answer with an error.
 */
export function defaultsBeside(request: WriteRequest, sent: Cells): Cells {
  let all = worked.get(request);
  if (!all) {
    const { stage, gate, table } = request;
    all = new Map(table.fields.flatMap((field) => { const cell = defaultCell(stage, field, stage.schema.defaults.get(field.id), gate.cause.userId); return cell === null ? [] : [[field.id, cell] as const]; }));
    worked.set(request, all);
  }
  return new Map([...all].filter(([id]) => !sent.has(id)));
}
