import type { BaseDescription, Id, SyncView } from '@sharetable/shared';

/**
 * Syncs that one person keeps together, because a link in one copy leads to another copy: this one and all that hang on it. Whoever takes one over
 * takes them all. `copies`: the base of the copies. The server decides the same way, `tiedTo` in `packages/server/src/data/syncs/making.ts`.
 */
export function tiedTo(syncs: readonly SyncView[], id: Id<'sync'>, copies: BaseDescription): SyncView[] {
  const own = syncs.find((sync) => sync.id === id);
  if (!own) return [];
  const beside = syncs.filter(({ source, copy, keeper, isMine }) => source !== null && source.baseId === own.source?.baseId && copy !== null && copy.baseId === own.copy?.baseId
    && keeper?.id === own.keeper?.id && isMine === own.isMine);
  const known = new Map(copies.tables.flatMap(({ fields }) => fields).map((field) => [field.id, field]));
  const ways = beside.map((sync) => ({ sync, tables: new Set([sync.copy?.tableId, ...sync.fields.flatMap(({ fieldId, how }) => {
    const field = how === 'link' && fieldId ? known.get(fieldId) : undefined;
    return field?.type === 'link' ? [field.options.tableId] : [];
  })]) }));
  const found = new Set([own.id]);
  // Each round reaches one link further, in both directions.
  for (let before = 0; before < found.size;) {
    before = found.size;
    const reached = new Set(ways.filter(({ sync }) => found.has(sync.id)).flatMap(({ tables }) => [...tables]));
    for (const { sync, tables } of ways) if ([...tables].some((table) => reached.has(table) && beside.some(({ copy }) => copy?.tableId === table))) found.add(sync.id);
  }
  return [own, ...beside.filter((sync) => sync !== own && found.has(sync.id))];
}
