import { createHash } from 'node:crypto';
import { AppError, isActorOperand, leavesOf } from '@sharetable/shared';
import type { FilterGroup, Id } from '@sharetable/shared';
import type { Gate } from '../gate.ts';
import type { TableSchema } from '../memory/schema.ts';
import type { Reading } from '../memory/stage.ts';
import { linkRules, rowRules } from '../query/eyes.ts';
import { readableTable } from '../query/plan.ts';

/** Only people who are signed in themselves: no token, no automation, and nobody who is looking through someone else's eyes. */
export function mayExport(stage: Reading, gate: Gate, tableId: Id<'table'>): { table: TableSchema; userId: Id<'user'> } {
  const { table, access } = readableTable(stage, gate, tableId);
  const { actor } = gate;
  if (actor.kind !== 'user' || actor.viewingAs || gate.readOnly || !access.permissions.has('export')) throw new AppError('notAllowed', 'You do not have the permission to export this table');
  return { table, userId: actor.userId };
}

/**
 * Everything that decides what this person sees of these fields, as one short text. If it is another one later, a file made with the first
 * may show something the person can't see any more. It is about rules, not about data: a file keeps the values of its time.
 */
export function rightsOn(stage: Reading, gate: Gate, tableId: Id<'table'>, fieldIds: readonly Id<'field'>[]): string {
  const { access } = readableTable(stage, gate, tableId);
  const fields = fieldIds.map((id) => [id, stage.schema.fields.has(id) && (access.fields.get(id) ?? 'hidden') !== 'hidden']);
  const [rows, links] = [rowRules(access), linkRules(stage.schema, gate, fieldIds.flatMap((id) => stage.schema.fields.get(id) ?? []))];
  // Rules like "records of my groups" change their meaning with the members.
  const asksForGroups = (filter: FilterGroup): boolean => leavesOf(filter).some(({ value }) => isActorOperand(value) && (value as { actor: string }).actor === 'usersInMyGroups');
  const filters = [...(access.recordFilters ?? []), ...(access.doorFilter ? [access.doorFilter] : []), ...links.flatMap(([, sight]) => sight?.recordFilters ?? [])];
  const colleagues = filters.some(asksForGroups) ? [...gate.usersInMyGroups].sort() : null;
  return createHash('sha256').update(JSON.stringify([tableId, fields, rows, links, colleagues])).digest('base64');
}
