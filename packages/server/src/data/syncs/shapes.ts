import { NAMING_TYPES, cutShort, ownZoneOf } from '@toastable/shared';
import type { Field, FieldType, Id, StoredCell, SyncHow } from '@toastable/shared';
import { isCellError, isEmptyCell, itemsOf, lookOf } from '../cells/context.ts';
import type { CellContext } from '../cells/context.ts';
import type { TextLookups } from '../cells/convert.ts';
import { fullText } from '../cells/fullText.ts';
import { recast } from '../cells/recast.ts';
import type { BaseSchema } from '../memory/schema.ts';
import type { SyncField } from './rows.ts';

/** How a field of the source looks in the copy. For a link that stays one, the options are worked out in `links.ts`. */
export interface Shape { how: SyncHow; type: FieldType; options: unknown }
const TEXT: Pick<Shape, 'type' | 'options'> = { type: 'longText', options: { rich: false } };
/** The most that a cell with text takes, see `cells/validate.ts`. */
const MAX_TEXT = 100_000;

interface Going { mustName?: boolean; asLink?: boolean; /** As it was chosen, see `SyncField`. */ zone?: SyncField['zone'] }
/** null: it can't go along. `mustName`: it names the records of the copy, so its values are texts of their own. `asLink`: what it links to is synced beside it. */
export function shapeOf(schema: BaseSchema, field: Field, { mustName = false, asLink = false, zone = null }: Going = {}): Shape | null {
  if (field.type === 'button') return null;
  const shape = plainShape(schema, field, asLink, zone);
  return mustName && !NAMING_TYPES.has(shape.type) ? { how: field.type === 'link' ? 'names' : 'value', ...TEXT } : shape;
}
/**
 * The copy always names a zone, or a base with another one would show other times (decision 035). What the field of the source names comes first, then what somebody
 * chose for this sync, then the zone of the base there.
 */
const zoneFor = (schema: BaseSchema, field: Field, chosen: SyncField['zone']): string => ownZoneOf(field) ?? (chosen === null || chosen === 'source' ? schema.timeZone : chosen);
function plainShape(schema: BaseSchema, field: Exclude<Field, { type: 'button' }>, asLink: boolean, zone: SyncField['zone']): Shape {
  const value = (type: FieldType, options: unknown): Shape => ({ how: 'value', type, options });
  switch (field.type) {
    case 'link': return asLink ? { how: 'link', type: 'link', options: null } : { how: 'names', ...TEXT };
    case 'attachment': return { how: 'files', type: 'attachment', options: {} };
    case 'lookup': return { how: 'value', ...TEXT };
    case 'count': case 'autonumber': return value('number', { precision: 0, allowNegative: true });
    case 'createdBy': case 'modifiedBy': return value('singleUser', { notify: false });
    case 'createdTime': case 'modifiedTime': return field.options.withTime ? value('dateTime', { format: 'iso', hour12: false, timeZone: zoneFor(schema, field, zone) }) : value('date', { format: 'iso' });
    case 'formula': case 'rollup': {
      const shown = lookOf(field, { field: (id) => schema.fields.get(id) }) ?? field;
      if (shown.type === 'number') return value('number', { precision: shown.options.precision, allowNegative: true });
      if (shown.type !== 'formula' && shown.type !== 'rollup') return value(shown.type, shown.options);
      switch (field.options.result) {
        case 'number': return value('number', { precision: 2, allowNegative: true });
        case 'checkbox': return value('checkbox', {});
        case 'date': return value('date', { format: 'iso' });
        case 'dateTime': return value('dateTime', { format: 'iso', hour12: false, timeZone: field.options.timeZone });
        default: return { how: 'value', ...TEXT };
      }
    }
    case 'dateTime': return { how: 'same', type: 'dateTime', options: { ...field.options, timeZone: zoneFor(schema, field, zone) } };
    default: return { how: 'same', type: field.type, options: field.options };
  }
}

/** Nothing of a result has to be found by its name. */
const NOTHING: TextLookups = { record: () => null, user: () => null };
/** The value of a field that goes along as `names` or `value`, for the cell of the copy. A result that went wrong is empty. */
export function plainCell(from: Field, to: Field, cell: StoredCell, context: CellContext): StoredCell {
  if (isEmptyCell(cell) || isCellError(cell)) return null;
  if (to.type === 'longText') return cutShort(from.type === 'link' ? namesOf(from, cell, context) : fullText(from, cell, context), MAX_TEXT) || null;
  if (to.type === 'singleUser') return typeof cell === 'string' ? cell : null;
  return recast(from, to, cell, context, NOTHING).cell;
}
const namesOf = (from: Field, cell: StoredCell, context: CellContext): string => itemsOf(from, cell).map((id) => context.linkName(id as Id<'record'>)).filter((name) => name !== '').join(', ');

/** What the values in the copy rest on besides the cells of the source. Another text: they can be different although no record changed. */
export function basisOf(schema: BaseSchema, field: Field, how: SyncHow, depth = 0): unknown {
  if (how === 'same' || how === 'files' || how === 'link' || depth > 20) return field.type;
  if (field.type === 'link') {
    const primary = schema.tables.get(field.options.tableId)?.primaryFieldId;
    const named = primary ? schema.fields.get(primary) : undefined;
    return ['link', field.options.tableId, named ? [named.id, basisOf(schema, named, 'value', depth + 1)] : null];
  }
  if (field.type === 'lookup') {
    const target = schema.fields.get(field.options.targetFieldId);
    return ['lookup', field.options, target ? basisOf(schema, target, 'value', depth + 1) : null];
  }
  return [field.type, field.options, schema.timeZone];
}
