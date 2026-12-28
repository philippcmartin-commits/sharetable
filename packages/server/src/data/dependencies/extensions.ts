import type { ExtensionUse, Id } from '@sharetable/shared';
import { storedPlaces, useIn } from '../extensions/places.ts';
import { usedVersion } from '../extensions/stored.ts';
import { cutExtension } from '../pages/cut.ts';
import { rolesInExtension } from './looks.ts';
import { toldOf } from './roles.ts';
import { namedInText } from './uses.ts';
import type { Asking, Part, Use } from './uses.ts';

/** The places beside the tables. A page with an extension is a page. */
export const extensionUses: Part = (asking, wanted) => {
  const { db, schema, may } = asking;
  const scope = { level: 'base', id: schema.id } as const;
  const [reads, builds] = [may('record.read', scope), may('schema.manage', scope)];
  return storedPlaces(db, schema.id).flatMap((place): Use[] => {
    const ids = namedInText(place.config, wanted);
    if (ids.size === 0) return [];
    const use = useIn(place);
    const all = use && rolesInExtension(use);
    const told = use && reads ? rolesInExtension(builds ? use : cutUse(asking, use)) : null;
    const extension = use && usedVersion(db, schema.id, use)?.name;
    return [...ids].flatMap((fieldId): Use[] => {
      const about = { fieldId, way: 'usedBy', kind: 'extension' } as const;
      const { roles, isCut } = toldOf(all?.of(fieldId) ?? [], told?.of(fieldId) ?? []);
      return [...(roles.length > 0 ? [{ ...about, item: { kind: 'extension' as const, id: place.id, name: place.name, extension: extension ?? null, roles } }] : []), ...(isCut || !all ? [{ ...about, item: null }] : [])];
    });
  });
};
function cutUse({ gate }: Asking, use: ExtensionUse): Pick<ExtensionUse, 'sources'> {
  const open = use.sources.filter(({ source }) => gate.table(source.tableId).permissions.has('record.read'));
  return cutExtension({ type: 'extension', description: '', ...use, sources: open }, { access: (_item, tableId: Id<'table'>) => gate.table(tableId), isPublished: () => false });
}
