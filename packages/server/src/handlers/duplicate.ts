import { t } from '@sharetable/shared';
import type { AccessService, Id } from '@sharetable/shared';
import { needFieldCopy, needTableCopy } from '../data/moving/duplicate/rights.ts';
import type { Moving } from '../data/moving/moving.ts';
import { missing, needFreeName } from '../data/structure/request.ts';
import { limitsOf } from '../data/syncs/limits.ts';
import type { Builder, StructureContext } from '../data/structure/index.ts';
import type { HandlerInput, Handlers } from '../http/server.ts';
import { gateFor, pathId } from './content.ts';
import type { ContentContext } from './content.ts';

interface DuplicateContext extends ContentContext, StructureContext { access: Pick<AccessService, 'can' | 'canInTrash'>; moving: Moving }
/** "Projects copy". A long name is cut, so that there is room for this and a number. */
export const copyName = (name: string): string => t('{name} copy', { name: [...name].slice(0, 200).join('') });

export function duplicateHandlers(context: DuplicateContext): Pick<Handlers, 'duplicateTable' | 'duplicateField'> {
  const { access, db, moving } = context;
  /** A new one each time it is asked for, because it remembers its answers. */
  const builder = (input: Pick<HandlerInput, 'actor' | 'door'>): Builder => ({
    gate: gateFor(context, input), may: (permission, scope) => access.can(input.actor, permission, scope).allowed, mayInTrash: (permission, scope) => access.canInTrash(input.actor, permission, scope),
  });
  return {
    duplicateTable(input) {
      const place = { baseId: pathId(input, 'baseId'), tableId: pathId(input, 'tableId') };
      const { name, withRecords } = input.body;
      const need = () => needTableCopy(context, builder(input), place, withRecords);
      const { table } = need();
      const userId: Id<'user'> | null = input.actor.kind === 'user' ? input.actor.userId : null;
      if (!userId) throw missing();
      if (name !== undefined) needFreeName(db, 'tables', place.baseId, name);
      const { id } = moving.duplicateTable({ ...place, userId, name: name ?? copyName(table.name), withRecords, need: () => { need(); } });
      const warnings = limitsOf(db, place.tableId) ? [t('A sync keeps the original up to date. The duplicate is an ordinary table: no sync changes it, and everybody can change it as their rights allow')] : [];
      return { ...moving.read(userId, id), warnings };
    },
    async duplicateField(input) {
      const place = { baseId: pathId(input, 'baseId'), tableId: pathId(input, 'tableId'), fieldId: pathId(input, 'fieldId') };
      const need = () => needFieldCopy(context, builder(input), place);
      const { name: old } = need();
      if (input.body.name !== undefined) needFreeName(db, 'fields', place.tableId, input.body.name);
      return moving.duplicateField({ ...place, name: input.body.name ?? copyName(old), need: () => { need(); } });
    },
  };
}
