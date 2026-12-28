import { chosenFields, fitsSetting, phrase } from '@sharetable/shared';
import type { ExtensionManifest, ExtensionUse, Field, Id, PageProblem, Said } from '@sharetable/shared';
import type { Unsaid } from '../../language/said.ts';

/** `problems`: without it the extension can't do its work. `hints`: it can, but it asks for more than it gets, or gets something it has no use for. */
interface Compared { problems: Unsaid<PageProblem>[]; hints: Unsaid<PageProblem>[] }
const MAY = { create: 'allowCreate', delete: 'allowDelete' } as const;
export const NONE_CHOSEN: Unsaid<PageProblem> = { path: ['extensionId'], message: phrase('No extension is chosen, or it was deleted, or it belongs to another workspace') };

/**
 * What a version needs, next to what was chosen here. A new version never gets more by itself: what it needs in addition is told here until somebody who builds here
 * chooses it. Fields that are gone are told elsewhere, for all kinds of pages.
 */
export function compareNeeds({ sources, settings }: Pick<ExtensionUse, 'sources' | 'settings'>, { needs }: ExtensionManifest, field: (id: Id<'field'>) => Field | undefined): Compared {
  const found: Compared = { problems: [], hints: [] };
  const problem = (path: PageProblem['path'], message: Said): void => { found.problems.push({ path, message }); };
  const hint = (path: PageProblem['path'], message: Said): void => { found.hints.push({ path, message }); };
  for (const table of needs.tables) {
    const index = sources.findIndex((one) => one.key === table.key);
    const chosen = sources[index];
    if (!chosen) { problem(['sources'], phrase('The extension needs a table for “{label}”', { label: table.label })); continue; }
    const at = ['sources', index];
    for (const need of table.fields) {
      const path = [...at, 'fields', need.key];
      const ids = chosenFields(chosen, need.key);
      if (ids.length === 0) {
        if (need.optional) hint(path, phrase('The extension can use a field for “{label}”', { label: need.label }));
        else problem(path, phrase('The extension needs a field for “{label}”', { label: need.label }));
      };
      if (ids.length > 1 && !need.many) problem(path, phrase('“{label}” takes one field only', { label: need.label }));
      if (ids.some((id) => { const one = field(id); return one !== undefined && !need.types.includes(one.type); })) problem(path, phrase('“{label}” needs a field of another type', { label: need.label }));
    }
    for (const key of Object.keys(chosen.fields)) if (!table.fields.some((need) => need.key === key)) hint([...at, 'fields', key], phrase('This version has no use for this field any more'));
    const { source } = chosen;
    for (const right of table.may) {
      if (right === 'update') { if (!source.fields.some((one) => one.editable)) hint([...at, 'source'], phrase('In “{label}” it would like to change records', { label: table.label })); continue; }
      const allowed = MAY[right];
      if (!source[allowed]) hint([...at, 'source', allowed], right === 'create'
        ? phrase('In “{label}” it would like to create records', { label: table.label }) : phrase('In “{label}” it would like to delete records', { label: table.label }));
    }
  }
  sources.forEach(({ key }, index) => { if (!needs.tables.some((table) => table.key === key)) hint(['sources', index], phrase('This version has no use for this table any more')); });
  for (const setting of needs.settings) if (Object.hasOwn(settings, setting.key) && !fitsSetting(setting, settings[setting.key])) {
    problem(['settings', setting.key], phrase('“{label}” has a value that does not fit', { label: setting.label }));
  }
  return found;
}
