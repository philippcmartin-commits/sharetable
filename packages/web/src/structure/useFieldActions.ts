import { useState } from 'react';
import type { BaseDescription, FieldDescription, Id, TableDescription } from '@sharetable/shared';
import { tell } from '../parts/Toasts.tsx';
import { currentBase } from '../state/places.ts';
import type { ListConfig } from '../table/viewConfig.ts';
import type { ViewDraft } from '../table/ViewDraft.ts';
import type { FieldActions } from '../view/fieldMenu.ts';
import { duplicateField, duplicateWithValues } from './actions.ts';
import type { Asking } from './asking.ts';
import { placedFields } from './field/placing.ts';
import type { Beside } from './field/placing.ts';
import { may } from './rights.ts';

/** What the columns of an open view can do to the fields of its table. `onAdd` null and no actions: this person may not change them. */
export function useFieldActions(base: BaseDescription, table: TableDescription, draft: ViewDraft<ListConfig>) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const isAllowed = may(table, 'schema.manage');
  /** The table as it is after the change, not as it was when the menu opened. */
  const now = (): TableDescription => currentBase()?.tables.find(({ id }) => id === table.id) ?? table;
  const place = (id: Id<'field'>, beside: Beside): void => { draft.change({ fields: placedFields(now(), draft.state.get().config.fields, id, beside) }); };
  const actionsFor = (field: FieldDescription): FieldActions | null => (isAllowed ? {
    onChange: () => { setAsking({ kind: 'field', table, field }); },
    onDescribe: () => { setAsking({ kind: 'describeField', table, field }); },
    onDuplicate: (withValues) => { tell((withValues ? duplicateWithValues(base.id, field) : duplicateField(base.id, table, field)).then((id) => { place(id, { fieldId: field.id, side: 'right' }); })); },
    onInsert: (side) => { setAsking({ kind: 'field', table, field: null, onSaved: (id) => { place(id, { fieldId: field.id, side }); } }); },
    onLinking: (what) => { setAsking({ kind: 'linking', table, field, what, onSaved: (id) => { place(id, { fieldId: field.id, side: 'right' }); } }); },
    // Changes that wait to be saved go first. Later they would be saved without the field, and "undo" could not put it back in its place.
    onDelete: () => { draft.close(); setAsking({ kind: 'deleteField', table, field }); },
  } : null);
  return { asking, onClose: () => { setAsking(null); }, onAdd: isAllowed ? () => { setAsking({ kind: 'field', table, field: null }); } : null, actionsFor };
}
