import type { Id } from '@sharetable/shared';
import { linksOf } from '../forms/linkRows.ts';
import type { FormId } from '../forms/find.ts';
import { prepared } from '../memory/statements.ts';
import { configFor } from '../structure/describe.ts';
import { viewFrom } from '../structure/storedViews.ts';
import { tableOf } from './fields.ts';
import { rolesInView } from './looks.ts';
import { toldOf } from './roles.ts';
import { namedInText } from './uses.ts';
import type { Asking, FieldId, Part, Use } from './uses.ts';

/** The columns of a view only say which fields it shows. They can be hundreds, so they are never read; in a form the same list is the questions. */
const VIEWS = `SELECT v.id, v.table_id, v.name, v.owner_id, v.locked, CASE WHEN json_extract(v.config, '$.type') = 'form' THEN v.config ELSE json_set(v.config, '$.fields', json('[]')) END AS config
  FROM views v JOIN tables t ON t.id = v.table_id WHERE t.base_id = ? AND v.deleted_at IS NULL AND t.deleted_at IS NULL ORDER BY t.position, t.id, v.position, v.id`;

export const viewUses: Part = (asking, wanted) => {
  const { db, schema, gate } = asking;
  const links = linkedForms(asking, wanted);
  return prepared(db, VIEWS).all(schema.id).flatMap((row): Use[] => {
    const open = links.named.get(row['id'] as FormId) ?? new Set();
    const ids = new Set([...namedInText(String(row['config']), wanted), ...open]);
    if (ids.size === 0) return [];
    const view = viewFrom(row);
    const all = view.config && rolesInView(view.config);
    const shown = configFor(db, gate, schema, view);
    const told = shown && rolesInView(shown);
    return [...ids].flatMap((fieldId): Use[] => {
      const about = { fieldId, way: 'usedBy', kind: 'view' } as const;
      const { roles, isCut } = toldOf([...all?.of(fieldId) ?? [], ...(open.has(fieldId) ? ['openLink' as const] : [])], [...told?.of(fieldId) ?? [], ...(told && links.mayTell ? ['openLink' as const] : [])]);
      const { id, name, ownerId, tableId } = view;
      return [
        ...(roles.length > 0 && view.config ? [{ ...about, item: { kind: 'view' as const, id, name, type: view.config.type, table: tableOf(schema, tableId), personal: ownerId !== null, roles } }] : []),
        // A view that can't be read any more names the field, and nobody can say for what.
        ...(isCut || !all ? [{ ...about, item: null }] : []),
      ];
    });
  });
};

/** What links open is a copy of the form from when it was published. `mayTell`: the same people who get the list of links. */
export function linkedForms({ db, schema, may }: Asking, wanted: ReadonlySet<FieldId>): { mayTell: boolean; named: ReadonlyMap<FormId, ReadonlySet<FieldId>> } {
  const scope = { level: 'base', id: schema.id } as const;
  const named = new Map<Id<'view'> | Id<'page'>, Set<FieldId>>();
  for (const { formId, form } of linksOf(db, schema.id, null)) for (const id of namedInText(form, wanted)) named.set(formId, (named.get(formId) ?? new Set()).add(id));
  return { mayTell: may('form.publishLink', scope) || may('access.manage', scope), named };
}
