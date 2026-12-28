import type { Id, InVersions, PageConfig, PageRole, TableAccess } from '@sharetable/shared';
import type { FormId } from '../forms/find.ts';
import { cutForReader } from '../pages/cut.ts';
import { readConfig, storedInterfaces, storedPages } from '../pages/stored.ts';
import type { StoredPage } from '../pages/stored.ts';
import { rolesInPage } from './looks.ts';
import { Roles, toldOf } from './roles.ts';
import { namedInText } from './uses.ts';
import type { Asking, FieldId, Part, Use } from './uses.ts';
import { linkedForms } from './views.ts';

const NOTHING = new Roles<PageRole>();
export const pageUses: Part = (asking, wanted) => {
  const { db, schema, may } = asking;
  const links = linkedForms(asking, wanted);
  return storedInterfaces(db, schema.id).flatMap((inside) => {
    const scope = { level: 'interface', id: inside.id } as const;
    const [reads, builds] = [may('record.read', scope), may('interface.edit', scope)];
    return storedPages(db, inside.id).flatMap((page): Use[] => {
      const open = links.named.get(page.id as FormId) ?? new Set<FieldId>();
      const named = { draft: namedInText(page.draft, wanted), published: namedInText(page.published, wanted) };
      const ids = new Set([...named.draft, ...named.published, ...open]);
      if (ids.size === 0) return [];
      const published = readConfig(page.published);
      const draft = page.draft === page.published ? published : readConfig(page.draft);
      const inPublished = published ? rolesInPage(published) : NOTHING;
      const inDraft = draft === published ? inPublished : draft ? rolesInPage(draft) : NOTHING;
      const forReaders = !builds && reads && published ? rolesForReader(asking, page, published) : NOTHING;
      return [...ids].flatMap((fieldId): Use[] => {
        const about = { fieldId, way: 'usedBy', kind: 'page' } as const;
        const atLink: PageRole[] = open.has(fieldId) ? ['openLink'] : [];
        const [live, built] = [[...inPublished.of(fieldId), ...atLink], inDraft.of(fieldId)];
        const told = [...(builds ? [...live, ...built] : forReaders.of(fieldId)).filter((role) => role !== 'openLink'), ...((builds || (reads && published)) && links.mayTell ? atLink : [])];
        const { roles, isCut } = toldOf([...new Set([...live, ...built])], told);
        const versions: InVersions = !builds || built.length === 0 ? 'published' : live.length === 0 ? 'draft' : 'both';
        const type = (published ?? draft)?.type;
        return [
          ...(roles.length > 0 && type ? [{ ...about, item: { kind: 'page' as const, id: page.id, name: page.name, type, interface: { id: inside.id, name: inside.name }, versions, mayBuild: builds, roles } }] : []),
          ...(isCut || (!draft && named.draft.has(fieldId)) || (!published && named.published.has(fieldId)) ? [{ ...about, item: null }] : []),
        ];
      });
    });
  });
};

/** What somebody who doesn't build learns from opening the page. */
function rolesForReader({ schema, gate }: Asking, { id: pageId }: StoredPage, page: PageConfig): Roles<PageRole> {
  const through = (item: number | null, tableId: Id<'table'>): TableAccess => gate.through({ via: 'page', pageId, draft: false, ...(item === null ? {} : { item }) }).table(tableId);
  // A form says what it asks, and never that it writes more than that or when it asks something.
  if (page.type === 'form') return new Roles<PageRole>().add('question', ...page.fields.filter(({ asked, fieldId }) => asked && through(null, page.tableId).fields.get(fieldId) === 'editable').map(({ fieldId }) => fieldId));
  return rolesInPage(cutForReader(page, { access: through, field: (id) => schema.fields.get(id), isPublished: () => true, works: () => true }));
}
