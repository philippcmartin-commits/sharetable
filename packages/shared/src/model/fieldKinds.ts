import type { FieldType } from './fields.ts';

/** Filled by the server. Writing to one of these is an error, not a silent skip. */
export const READ_ONLY_TYPES: ReadonlySet<FieldType> = new Set([
  'lookup', 'rollup', 'count', 'formula', 'autonumber', 'button', 'createdTime', 'modifiedTime', 'createdBy', 'modifiedBy',
]);
/**
 * Never changed by somebody without an account who has a link to a page, whatever the page allows (decision 034). People are not named to strangers, a file can be
 * anything, and the rest nobody fills in.
 */
export const NEVER_BY_LINK: ReadonlySet<FieldType> = new Set([...READ_ONLY_TYPES, 'singleUser', 'multiUser', 'attachment']);
/** Values that depend on other cells and are recalculated in the same transaction as the change. */
export const COMPUTED_TYPES: ReadonlySet<FieldType> = new Set(['lookup', 'rollup', 'count', 'formula']);
/**
 * A record can be named by these, because their cell is a text of its own. Links, options and people only show names from elsewhere:
 * those would change without the record, be cut for some readers, and could go round in circles.
 */
export const NAMING_TYPES: ReadonlySet<FieldType> = new Set([
  'text', 'longText', 'url', 'email', 'phone', 'number', 'currency', 'percent', 'duration', 'date', 'dateTime', 'createdTime', 'modifiedTime', 'autonumber', 'formula',
]);

/** Records are made later than the default, so it can't name another record or have a file that belongs to one. */
/** With one of these as its first field, a record can be made from its name alone. */
export const NAMED_BY_TEXT: ReadonlySet<FieldType> = new Set(['text', 'longText', 'url', 'email', 'phone']);
export const takesDefault = (type: FieldType): boolean => !READ_ONLY_TYPES.has(type) && type !== 'link' && type !== 'attachment';
export const takesNow = (type: FieldType): boolean => type === 'date' || type === 'dateTime';
export const takesMaker = (type: FieldType): boolean => type === 'singleUser' || type === 'multiUser';
