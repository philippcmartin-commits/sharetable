import { useRef } from 'react';
import type { BaseDescription, Id, ReadCell, TableDescription } from '@toastable/shared';
import { call } from '../api/call.ts';
import { guess } from '../fields/guess.ts';
import type { GridConfig } from '../grid/columns.ts';
import { useLoad } from '../parts/useLoad.ts';
import { useStore } from '../state/store.ts';
import { pendingKey } from '../table/Changes.ts';
import type { Known } from '../table/TableData.ts';
import { unsettled } from '../table/unsettled.ts';
import { hiddenFields, isElsewhere } from './showing.ts';

export interface Typed { recordId: string; fieldId: string; value: ReadCell | undefined }
interface Where { base: BaseDescription; table: TableDescription; shown: GridConfig['fields']; viewId: Id<'view'> | undefined }
const NONE: ReadonlySet<string> = new Set();
/** Which fields of the open record are left out now. `viewId`: in a base, where the server is asked about conditions with fields that this person can't see. */
export function useHidden({ base, table, shown, viewId }: Where, record: Known | null | undefined, typed: Typed | null): ReadonlySet<string> {
  const { unsaved } = useStore(unsettled);
  const params = record && viewId && shown.some(({ showIf }) => showIf && isElsewhere(showIf, table)) ? { baseId: base.id, tableId: table.id, viewId, recordId: record.id as Id<'record'> } : null;
  const { data } = useLoad(params && record ? `${viewId} ${record.id} ${record.readAt}` : '', async () => (params ? { recordId: params.recordId, ...await call('readHiddenFields', { params }) } : null));
  // While it is asked again, the last answer counts. Otherwise the field would come and go with every change.
  const last = useRef(data);
  if (data) last.current = data;
  if (!record) return NONE;
  const fields = { ...record.fields };
  // As the fields show it: with what couldn't be saved, and with what is being written.
  for (const { key, fieldId, edit } of unsaved) {
    const field = key === pendingKey(record.id, fieldId) ? table.fields.find(({ id }) => id === fieldId) : undefined;
    const kept = field && guess(field, edit.fields[fieldId]);
    if (kept !== undefined) fields[fieldId] = kept;
  }
  if (typed?.recordId === record.id && typed.value !== undefined) fields[typed.fieldId] = typed.value;
  return hiddenFields({ base, table }, shown, { ...record, fields }, viewId ? last.current?.recordId === record.id ? last.current.fieldIds : null : [], Date.now());
}
