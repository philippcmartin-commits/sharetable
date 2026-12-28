import { fieldsInFilter } from '@sharetable/shared';
import type { DependencyItem, Id, SyncRole } from '@sharetable/shared';
import { placeFor } from '../syncs/places.ts';
import { readSync } from '../syncs/rows.ts';
import { syncUsesOf } from '../syncs/uses.ts';
import type { SyncUse } from '../syncs/uses.ts';
import { isReadable } from '../structure/reach.ts';
import type { Asking, FieldId, Part, Use } from './uses.ts';

const ROLES: Record<Exclude<SyncUse['kind'], 'table'>, SyncRole> = { field: 'synced', link: 'synced', condition: 'condition', linkedName: 'linkedName' };

export const syncUses: Part = (asking, wanted) => {
  const { schema } = asking;
  const tables = new Set([...wanted].flatMap((id) => schema.fields.get(id)?.tableId ?? []));
  return [...tables].flatMap((tableId) => {
    const found = syncUsesOf(asking.db, tableId).flatMap((use) => (use.fieldId !== null && use.kind !== 'table' && wanted.has(use.fieldId) ? [{ ...use, fieldId: use.fieldId, role: ROLES[use.kind] }] : []));
    // A field that goes along and decides which records do is one line. A link that takes its name along is another field, so another line.
    const lines = Map.groupBy(found, ({ syncId, fieldId, role, other }) => `${syncId} ${fieldId} ${role === 'linkedName' ? other.fieldId : ''}`);
    return [...lines.values()].flatMap((line) => usesOf(asking, line));
  });
};

type Line = (SyncUse & { fieldId: FieldId; role: SyncRole })[];
function usesOf(asking: Asking, line: Line): Use[] {
  const use = line.find(({ role }) => role !== 'condition') ?? line[0];
  if (!use) return [];
  const { db, gate } = asking;
  const { fieldId, syncId, side, goesBack, other } = use;
  const field = other.fieldId && nameIn(asking, other.baseId, other.fieldId);
  const told = line.filter(({ role }) => (side === 'copy' ? true : manages(asking) ? role !== 'condition' || seesConditions(asking, syncId) : role !== 'condition' && field !== null)).map(({ role }) => role);
  const item: DependencyItem = { kind: 'sync', id: syncId, side, roles: told, goesBack, other: placeFor(db, gate, other), field: field || null };
  const about = { fieldId, kind: 'sync' } as const;
  // Its values come from the other side. If changes go back, the other side also takes them from here.
  const ways: Use['way'][] = side === 'source' ? (goesBack ? ['usedBy', 'uses'] : ['usedBy']) : goesBack ? ['uses', 'usedBy'] : ['uses'];
  return ways.flatMap((way) => [...(told.length > 0 ? [{ ...about, way, item }] : []), ...(told.length < line.length ? [{ ...about, way, item: null }] : [])]);
}
/** They get the list of syncs of this base. Whoever sees a table that is a copy is told so, too, and nobody else. */
const manages = ({ schema, may }: Asking): boolean => may('access.manage', { level: 'base', id: schema.id });
function seesConditions({ db, gate, schema }: Asking, id: Id<'sync'>): boolean {
  const conditions = readSync(db, id)?.conditions;
  return !conditions || [...fieldsInFilter(conditions)].every((field) => isReadable(gate, schema, field));
}
function nameIn({ gate, schemaOf }: Asking, baseId: Id<'base'>, id: FieldId): { id: FieldId; name: string } | null {
  const schema = schemaOf(baseId);
  const field = schema?.fields.get(id);
  return schema && field && isReadable(gate, schema, id) ? { id, name: field.name } : null;
}
