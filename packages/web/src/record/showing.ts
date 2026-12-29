import { compileFilter } from '@toastable/shared';
import type { ApiRecord, BaseDescription, Field, FieldDescription, FilterGroup, ReadCell, StoredCell, StoredRecord, TableDescription, ViewConfig } from '@toastable/shared';
import { itemsOf, lookOf, shownBy } from '../fields/look.ts';
import { readNumber } from '../fields/editors/NumberEditor.tsx';
import { conditionsIn } from '../table/viewConfig.ts';

type Shown = Exclude<ViewConfig, { type: 'form' }>['fields'];
type Place = { base: BaseDescription; table: Pick<TableDescription, 'fields'> };
const named = (showIf: FilterGroup): string[] => conditionsIn(showIf).map(({ fieldId }) => fieldId);
/** Without conditions in it, or with a field that isn't here: the server has to say what it comes to. */
export const isElsewhere = (showIf: FilterGroup, { fields }: Place['table']): boolean => showIf.items.length === 0 || named(showIf).some((id) => !fields.some((field) => field.id === id));

/** What comes from the server and what was just entered, as the filter reads it: IDs instead of names. */
function stored(value: unknown): StoredCell {
  if (Array.isArray(value)) return value.map(stored) as StoredCell;
  if (typeof value !== 'object' || value === null || 'error' in value) return (value ?? null) as StoredCell;
  if ('linkedRecordId' in value) return { recordId: value.linkedRecordId, value: stored((value as { value?: unknown }).value) } as unknown as StoredCell;
  return ('id' in value ? value.id : null) as StoredCell;
}

/**
 * Fields that a condition hides for this record, by the values that are on the screen (decision 036). `decided`: what the server said about conditions of a view that
 * can't be worked out here; null while that isn't known, and then the field stays away. Through a page the record brings it along.
 */
export function hiddenFields({ base, table }: Place, shown: Shown, record: Pick<ApiRecord, 'id' | 'createdAt' | 'fields' | 'hides'>, decided: readonly string[] | null, nowMs: number): Set<string> {
  const hidden = new Set<string>(record.hides);
  const conditions = shown.filter(({ showIf }) => showIf);
  if (conditions.length === 0) return hidden;
  const fields = new Map<string, FieldDescription>(table.fields.map((field) => [field.id, field]));
  // What a lookup shows can stand in a table that this person can't open.
  for (const field of table.fields) if (field.type === 'lookup') { const shows = shownBy(field, base); if (shows) fields.set(field.options.targetFieldId, shows); }
  const names = new Map<string, string>();
  const files = new Map<string, { filename: string; mediaType: string; size: number }>();
  for (const { showIf } of conditions) for (const id of showIf ? named(showIf) : []) for (const one of itemsOf(record.fields[id] as ReadCell | undefined)) {
    if (typeof one !== 'object' || !('id' in one)) continue;
    if ('filename' in one) files.set(one.id, { filename: one.filename, mediaType: one.type, size: one.size }); else names.set(one.id, one.name);
  }
  const cells = new Map<string, StoredCell>();
  const context = {
    field: (id: string) => fields.get(id) as Field | undefined, linkName: (id: string) => names.get(id) ?? '', user: (id: string) => ({ name: names.get(id) ?? '' }), file: (id: string) => files.get(id),
    timeZone: base.timeZone, nowMs, userId: null, usersInMyGroups: new Set<never>(),
    see: (_record: StoredRecord, { id }: Field): StoredCell => { const known = cells.get(id); if (known !== undefined) return known; const cell = stored(record.fields[id]); cells.set(id, cell); return cell; },
  };
  for (const { fieldId, showIf } of conditions) {
    if (!showIf) continue;
    if (isElsewhere(showIf, table)) { if (record.hides === undefined && (decided === null || decided.includes(fieldId))) hidden.add(fieldId); }
    else if (!compileFilter(showIf, context)({ id: record.id } as StoredRecord)) hidden.add(fieldId);
  }
  return hidden;
}

/** The value of something that is being typed. undefined: it is none yet, or it only counts once it is chosen. */
export function typedValue(field: FieldDescription, base: BaseDescription, text: string): ReadCell | undefined {
  switch (field.type) {
    case 'text': case 'longText': case 'url': case 'email': case 'phone': return text === '' ? null : text;
    case 'number': case 'currency': case 'percent': case 'duration': { const read = readNumber(text, lookOf(field, base)); return 'value' in read ? read.value as ReadCell : undefined; }
    default: return undefined;
  }
}
