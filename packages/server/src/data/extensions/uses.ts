import { fieldsInFilter, tCount } from '@sharetable/shared';
import type { ExtensionUse, Id, Permission, Scope } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';
import { quoted } from '../../language/said.ts';
import { storedPlaces, useIn } from './places.ts';
import { usedVersion } from './stored.ts';

/** `table`: it shows records of it. `field`: it was chosen for the extension. `condition` and `sort`: they decide which records it gets, and in which order. */
type Kind = 'table' | 'field' | 'condition' | 'sort';
interface PlaceUse { id: Id<'extensionPlace'>; name: string; /** null: none is chosen, or it is gone. */ extension: { id: Id<'extension'>; name: string } | null; kinds: Kind[] }

/**
 * The places in a base that use this table or this field, in their order. It asks nobody for rights: whoever calls it decides who may hear of a place.
 * Pages with an extension are not among them. They say with `fieldsInPage` what they use, like every page.
 */
export const placesUsing = (db: Database, baseId: Id<'base'>, id: Id<'table'> | Id<'field'>): PlaceUse[] => storedPlaces(db, baseId).flatMap((place) => {
  const use = useIn(place);
  const kinds = use ? kindsIn(use, id) : [];
  if (!use || kinds.length === 0) return [];
  const used = usedVersion(db, baseId, use);
  return [{ id: place.id, name: place.name, extension: used && use.extensionId ? { id: use.extensionId, name: used.name } : null, kinds }];
});
function kindsIn({ sources }: ExtensionUse, id: string): Kind[] {
  const conditions = sources.flatMap(({ source }) => [source.filter, ...source.fields.map((field) => field.linkChoices)]).flatMap((filter) => (filter ? [...fieldsInFilter(filter)] : []));
  const found: Record<Kind, boolean> = {
    table: sources.some(({ source }) => source.tableId === id), field: sources.some(({ fields }) => Object.values(fields).flat().some((one) => one === id)),
    condition: conditions.some((one) => one === id), sort: sources.some(({ source }) => source.sort.some((sort) => sort.fieldId === id)),
  };
  return (Object.keys(found) as Kind[]).filter((kind) => found[kind]);
}

export const placesWarning = (names: readonly string[], knowsNames: boolean): string => (knowsNames
  ? tCount(names.length, 'An extension in this base uses this: {names}. Afterwards something is missing there.', '{count} extensions in this base use this: {names}. Afterwards something is missing there.', { names: quoted(names) })
  : tCount(names.length, 'An extension in this base uses this. Afterwards something is missing there.', '{count} extensions in this base use this. Afterwards something is missing there.'));
/** For somebody who is about to delete all of these. Whoever has only a role on a table learns that there is a place, but not its name. */
export function placeWarnings(db: Database, { may }: { may(permission: Permission, scope: Scope): boolean }, baseId: Id<'base'>, ids: readonly (Id<'table'> | Id<'field'>)[]): string[] {
  const names = [...new Map(ids.flatMap((id) => placesUsing(db, baseId, id)).map(({ id, name }) => [id, name])).values()];
  if (names.length === 0) return [];
  return [placesWarning(names, may('record.read', { level: 'base', id: baseId }))];
}
