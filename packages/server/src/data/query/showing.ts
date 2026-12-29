import { AppError, fieldsInFilter } from '@toastable/shared';
import type { FilterGroup, HiddenFieldsAnswer, Id } from '@toastable/shared';
import type { Gate } from '../gate.ts';
import { prepared } from '../memory/statements.ts';
import { describedView } from '../structure/describe.ts';
import { isReadable } from '../structure/reach.ts';
import { seesView, VIEW, viewFrom } from '../structure/storedViews.ts';
import { Eyes } from './eyes.ts';
import { hiddenBy } from './hiddenBy.ts';
import { visibleRow } from './read.ts';
import type { Reads } from './read.ts';

/** In a view of the base. Only for conditions with a field that this person can't see: all others the browser works out from what is on the screen. */
export function hiddenFields({ store, budget }: Reads, gate: Gate, { tableId, viewId, recordId }: { tableId: Id<'table'>; viewId: Id<'view'>; recordId: Id<'record'> }): HiddenFieldsAnswer {
  budget.mustAllow(gate, tableId, 1);
  return store.read(tableId, (stage) => {
    const record = visibleRow(new Eyes(stage, gate), tableId, recordId);
    const row = prepared(store.db, `${VIEW} WHERE id = ? AND table_id = ? AND deleted_at IS NULL`).get(viewId, tableId);
    const view = row && viewFrom(row);
    // A view that is closed for this person tells nothing about the records either.
    if (!view?.config || view.config.type === 'form' || !seesView({ gate }, view)
      || (describedView(store.db, gate, stage.schema, view)?.state ?? 'blocked') === 'blocked') throw new AppError('notFound', 'There is nothing at this address');
    budget.take(gate, tableId, 1);
    const sees = (id: Id<'field'>): boolean => isReadable(gate, stage.schema, id);
    const decides = (filter: FilterGroup): boolean => { const named = [...fieldsInFilter(filter)]; return named.every((id) => stage.schema.fields.has(id)) && !named.every(sees); };
    const asked = view.config.fields.flatMap(({ fieldId, showIf }) => (showIf && sees(fieldId) && decides(showIf) ? [{ fieldId, filter: showIf }] : []));
    return { fieldIds: hiddenBy(stage, asked)(record) };
  });
}
