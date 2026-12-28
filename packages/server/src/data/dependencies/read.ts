import { DEPENDENCY_LIMITS } from '@sharetable/shared';
import type { DependencyGroup, DependencyItem, DependencyKind, DependencySide, FieldDependencies, Id } from '@sharetable/shared';
import { missing } from '../structure/request.ts';
import type { Builder, StructureContext } from '../structure/request.ts';
import { automationUses, scriptGuesses } from './automations.ts';
import { extensionUses } from './extensions.ts';
import { fieldUses, tableOf, webOf } from './fields.ts';
import { pageUses } from './pages.ts';
import { ruleUses } from './rules.ts';
import { rulesIn } from '../syncs/names/rows.ts';
import { syncUses } from './syncs.ts';
import { askingFor } from './uses.ts';
import type { Asking, FieldId, Part, Use } from './uses.ts';
import { viewUses } from './views.ts';

/** Whatever else in a base can name fields. A new kind of thing gets its function here, and `test/dependencies/complete.test.ts` fails until it has one. */
const PARTS: readonly Part[] = [viewUses, pageUses, automationUses, syncUses, extensionUses, ruleUses];
/** In this order on the screen. */
const KINDS: readonly DependencyKind[] = ['table', 'field', 'view', 'page', 'automation', 'sync', 'extension', 'rule'];

/** Everything around these fields, whether the person may know it or not. */
export function usesOf(asking: Asking, ids: readonly FieldId[]): Use[] {
  const wanted = new Set(ids);
  return [...fieldUses(asking, webOf(asking.schema, rulesIn(asking.db, asking.schema.id)), wanted), ...[...PARTS, scriptGuesses].flatMap((part) => part(asking, wanted))];
}

/** For everybody who sees the field. They get what they could open anyway. */
export function readDependencies({ store }: Pick<StructureContext, 'store'>, builder: Pick<Builder, 'gate' | 'may'>, baseId: Id<'base'>, fieldId: FieldId): FieldDependencies {
  const schema = store.memory.schema(baseId);
  const asking = schema && askingFor(store, builder, schema);
  const field = asking?.seen(fieldId);
  // A token that only adds records knows the field, but reads nothing of the table.
  if (!asking || !field || !builder.gate.table(field.tableId).permissions.has('record.read')) throw missing();
  const web = webOf(asking.schema, rulesIn(asking.db, asking.schema.id));
  const near = fieldUses(asking, web, new Set([fieldId]));
  // The neighbours are asked in the same go, because each line says whether there is more behind it.
  const wanted = new Set([fieldId, ...near.flatMap(({ item }) => (item?.kind === 'field' ? [item.id] : []))]);
  const all = [...fieldUses(asking, web, wanted), ...PARTS.flatMap((part) => part(asking, wanted))];
  const goesOn = new Set(all.filter(({ item }) => item && !(item.kind === 'field' && item.id === fieldId)).map((use) => `${use.way} ${use.fieldId}`));
  const isTold = builder.gate.table(field.tableId).permissions.has('schema.manage');
  const own = all.filter((use) => use.fieldId === fieldId);
  const side = (uses: readonly Use[], way: Use['way']): DependencySide => sideOf(uses.filter((use) => use.way === way), (id) => goesOn.has(`${way} ${id}`), isTold);
  return {
    field: { id: fieldId, name: field.name, type: field.type, table: tableOf(asking.schema, field.tableId) },
    usedBy: side(own, 'usedBy'), uses: side(own, 'uses'), mayUse: side(scriptGuesses(asking, new Set([fieldId])), 'usedBy'),
  };
}
/** `isTold`: whoever may change the field learns that there is something else, and nothing more about it. */
function sideOf(uses: readonly Use[], goesOn: (id: FieldId) => boolean, isTold: boolean): DependencySide {
  const items = uses.flatMap(({ item }): DependencyItem[] => (item ? [item.kind === 'field' ? { ...item, more: goesOn(item.id) } : item] : []));
  const groups = KINDS.flatMap((kind) => {
    const found = items.filter((item) => item.kind === kind);
    return found.length > 0 ? [{ kind, count: found.length, items: found.slice(0, DEPENDENCY_LIMITS.items), hasMore: found.length > DEPENDENCY_LIMITS.items } as DependencyGroup] : [];
  });
  return { count: items.length, groups, hidden: isTold && uses.some(({ item }) => item === null) };
}
