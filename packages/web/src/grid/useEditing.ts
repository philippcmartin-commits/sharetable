import { useEffect, useRef, useState } from 'react';
import { t } from '@sharetable/shared';
import type { FieldDescription, TableDescription } from '@sharetable/shared';
import { isWritable } from '../fields/fieldTypes.ts';
import { itemsOf } from '../fields/look.ts';
import type { After } from '../fields/types.ts';
import { say } from '../parts/Toasts.tsx';
import { whyFixed } from '../syncs/signs.ts';
import { pendingKey } from '../table/Changes.ts';
import type { Changes } from '../table/Changes.ts';
import { saveCell } from '../table/saveCell.ts';
import type { TableData } from '../table/TableData.ts';
import { unsettled } from '../table/unsettled.ts';
import type { Column } from './columns.ts';
import type { Spot } from './selection.ts';
import type { BlockWork } from './useBlock.ts';

/** The cell that is being edited: this field of this record, and never "the third row". Rows and columns can move while somebody types. */
interface Editing { recordId: string; field: FieldDescription; /** What was typed to begin. */ start: string | null; /** The record as it was then. */ revision: number | undefined; /** The place where it began. */ place: number }
export function useEditing({ table, data, changes, columns, block, activePlace, onGo }: {
  table: TableDescription; data: TableData; changes: Changes; columns: readonly Column[]; block: BlockWork; activePlace: number | undefined; /** The editor is closed. */ onGo: (after: After) => void;
}) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const now = useRef(editing);
  const put = (next: Editing | null): void => { now.current = next; setEditing(next); };
  // While someone types, nothing moves.
  useEffect(() => (editing ? data.hold({ still: true }) : undefined), [editing, data]);
  // What was just edited stays where it is until the next record is chosen.
  const kept = useRef<(() => void) | null>(null);
  const letGo = (): void => { kept.current?.(); kept.current = null; };
  useEffect(() => letGo, [activePlace]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = (recordId: string, field: FieldDescription, value: unknown, revision: number | undefined): void => { void block.run(() => saveCell(changes, recordId, field, value, revision)); };
  return {
    editing, letGo, isKept: kept.current !== null, end: (): void => { put(null); },
    begin({ place, column }: Spot, start: string | null): void {
      const [record, field] = [data.at(place), columns[column]?.field];
      if (!record || !field) return;
      if (!isWritable(field)) { if (start === null) say(t('{where}: {message}', { where: field.name, message: whyFixed(table, field.id) ?? t('This can\'t be changed here.') })); return; }
      kept.current ??= data.hold();
      const key = pendingKey(record.id, field.id);
      const unsaved = unsettled.get().unsaved.find((one) => one.key === key);
      // An own change that is still on its way would look like one of somebody else.
      put({ recordId: record.id, field, start, place, revision: unsaved ? unsaved.edit.ifRevision : changes.state.get().pending.has(key) ? undefined : record.revision });
    },
    /** What an editor gets. It can still call after the next one is open, then it only saves. */
    handlersOf(one: Editing) {
      const close = (after: After): void => { if (now.current === one) { put(null); onGo(after); } };
      return { onSave(value: unknown, after: After): void { save(one.recordId, one.field, value, one.revision); close(after); }, onClose: close };
    },
    /** false: it is no checkbox. */
    tick({ place, column }: Spot): boolean {
      const [record, field] = [data.at(place), columns[column]?.field];
      if (!record || field?.type !== 'checkbox' || !isWritable(field)) return false;
      save(record.id, field, itemsOf(record.fields[field.id] as never).length === 0, undefined);
      return true;
    },
  };
}
