import { t } from '@sharetable/shared';
import type { FieldDescription, ListGroup, ListHead, ReadCell } from '@sharetable/shared';
import type { Stretch } from '../../table/stretches.ts';

/** Records with the same value. `start`: the place of the first one in the list. */
export interface Stack { key: string; /** What a record gets that is put here. */ value: ReadCell; name: string; hue: string | undefined; start: number; count: number }
/** The stack of records without a value. */ export const NONE = 'none';

/** Which stack a value belongs to. */
export function keyOf(value: unknown): string {
  const one: unknown = Array.isArray(value) ? value[0] : value;
  return typeof one === 'object' && one !== null && 'id' in one ? String(one.id) : NONE;
}
function stackOf(value: ReadCell, group: ListGroup | undefined): Stack {
  const one: unknown = Array.isArray(value) ? value[0] : value;
  const known = typeof one === 'object' && one !== null ? one as { name?: string; color?: string } : null;
  return { key: keyOf(value), value: known ? value : null, name: known ? known.name || t('Unnamed record') : t('Empty'), hue: known?.color, start: group?.start ?? 0, count: group?.count ?? 0 };
}
/** One for each option in its order, also without records, and last the one without a value. Of people and linked records there are only those with records. */
export function stacksOf(field: FieldDescription, groups: readonly ListGroup[]): Stack[] {
  const outer = groups.filter(({ level }) => level === 0);
  const byKey = new Map(outer.map((group) => [keyOf(group.value), group]));
  const values: ReadCell[] = field.type === 'singleSelect' ? field.options.options : [];
  const listed = new Set(values.map(keyOf));
  const others = outer.filter(({ value }) => { const key = keyOf(value); return key !== NONE && !listed.has(key); });
  return [...values.map((value) => stackOf(value, byKey.get(keyOf(value)))), ...others.map((group) => stackOf(group.value, group)), stackOf(null, byKey.get(NONE))];
}
/** Where the visible cards stand in a list. `seen`: from and to within each stack that is on the screen. */
export function stretchesOf(field: FieldDescription, head: ListHead, seen: ReadonlyMap<string, Stretch>): Stretch[] {
  return stacksOf(field, head.groups ?? []).flatMap(({ key, start, count }): Stretch[] => {
    const part = seen.get(key);
    // Stacks can have become shorter than they were scrolled.
    const from = part ? Math.max(0, Math.min(part[0], count - (part[1] - part[0]))) : 0;
    return part && count > 0 ? [[start + from, start + Math.min(count, from + part[1] - part[0])]] : [];
  });
}
