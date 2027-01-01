import { t } from '@toastable/shared';
import type { Id, PageSource, TableDescription } from '@toastable/shared';
import type { OpenPart } from '../building.ts';
import { usesOf } from '../draft/used.ts';
import { withShown } from './fieldList.ts';

type FieldId = Id<'field'>;
export type Listed = PageSource['fields'][number];
export type ListedChange = Partial<Listed> | ((listed: Listed) => Listed);
interface FieldList {
  setFields: (make: (fields: Listed[]) => Listed[], label: string, topic?: string) => void; show: (ids: readonly FieldId[], isShown: boolean) => void;
  setListed: (id: FieldId, changes: ListedChange, topic?: string) => void;
  /** What needs it, and so keeps it shown. */ neededBy: (id: FieldId) => string | undefined; /** What uses it without showing it. */ usedBy: (id: FieldId) => string | undefined;
  /** The table whose fields can decide whether this one is there. null: nothing can. */ conditional: (id: FieldId) => TableDescription | null;
  /** Somebody could change something there. Behind a chart nobody can. */ mayEdit: boolean;
}
/** The fields of a part and everything that can be set for one of them, for the list at the side and for the one that is chosen in an open record. */
export function fieldListOf({ part, table, change }: OpenPart): FieldList {
  const { seen, unseen } = usesOf(part);
  // Where a record opens on a page of its own, that one has its own conditions.
  const opensHere = !('measure' in part) && part.source.detailPageId === null;
  const setFields: FieldList['setFields'] = (make, label, topic) => { change((now) => ({ source: { ...now.source, fields: make(now.source.fields) } }), label, topic); };
  return {
    setFields, neededBy: (id) => seen.get(id), usedBy: (id) => unseen.get(id), mayEdit: !('measure' in part),
    show: (ids, isShown) => { setFields((all) => withShown(all, ids, isShown), isShown ? t('showing a field') : t('hiding a field')); },
    setListed: (id, changes, topic) => {
      setFields((all) => all.map((one) => (one.fieldId === id ? typeof changes === 'function' ? changes(one) : { ...one, ...changes } : one)), t('the change of a field'), topic);
    },
    conditional: (id) => (table && id !== table.primaryFieldId && (opensHere || part.source.fields.some((one) => one.fieldId === id && one.showIf)) ? table : null),
  };
}
