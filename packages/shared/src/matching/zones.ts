import type { Field } from '../model/fields.ts';

/** The zone that a field names itself. null: it follows its base, or it shows no moments. */
export function ownZoneOf(field: Field): string | null {
  switch (field.type) {
    case 'dateTime': case 'createdTime': case 'modifiedTime': case 'formula': case 'rollup': return field.options.timeZone ?? null;
    default: return null;
  }
}
/** The zone a field shows its moments in. `context.timeZone`: that of its base. */
export const zoneOf = (field: Field, context: { timeZone: string }): string => ownZoneOf(field) ?? context.timeZone;
