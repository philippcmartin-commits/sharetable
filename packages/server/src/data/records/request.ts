import { AppError } from '@sharetable/shared';
import type { Id, Permission } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { TableSchema } from '../memory/schema.ts';
import type { Stage } from '../memory/stage.ts';
import { Sight } from './sight.ts';
import { textLookups } from './textLookups.ts';
import type { Writing } from './values.ts';

export interface WriteRequest extends Writing { table: TableSchema }

export function refuseReadOnly(gate: Gate): void {
  if (gate.readOnly) throw new AppError('notAllowed', 'This access only allows reading');
}
export const unknownTable = (): AppError => new AppError('notFound', 'This table does not exist');

/** The checks every write starts with. A table out of reach answers like one that doesn't exist. */
export function openRequest(stage: Stage, gate: Gate, tableId: Id<'table'>, permissions: readonly Permission[], convertText = false): WriteRequest {
  refuseReadOnly(gate);
  const access = gate.table(tableId);
  const table = stage.schema.tables.get(tableId);
  if (!table || access.permissions.size === 0) throw unknownTable();
  if (!permissions.every((permission) => access.permissions.has(permission))) throw new AppError('notAllowed', 'Your role does not allow this');
  const sight = new Sight(stage, gate);
  return { stage, gate, table, sight, lookups: textLookups(stage, gate, sight), convertText };
}
