import { NAMING_TYPES, t } from '@sharetable/shared';
import type { FieldDescription, FieldType, TableDescription } from '@sharetable/shared';
import { FIELD_NAMES } from '../../fields/fieldTypes.ts';

/** Every type with one line on what it is for, in the order in which people are likely to need them. */
export const TYPE_GROUPS: readonly (readonly [group: string, types: readonly (readonly [FieldType, string])[]])[] = [
  [t('Text'), [
    ['text', t('A name, a title, one line of anything')], ['longText', t('Notes over several lines')], ['email', t('Opens a new message')], ['url', t('Opens a page on the web')], ['phone', t('Calls the number')],
  ]],
  [t('Choices'), [['singleSelect', t('One option from your list, such as a status')], ['multiSelect', t('Any number of options from your list, such as tags')], ['checkbox', t('Yes or no')]]],
  [t('Numbers'), [
    ['number', t('Whole or with decimals')], ['currency', t('An amount of money')], ['percent', t('A share of something')], ['duration', t('Hours, minutes and seconds')], ['rating', t('One to ten stars')],
  ]],
  [t('Dates, people and files'), [
    ['date', t('A day')], ['dateTime', t('A day with the time')], ['singleUser', t('One person from this base')], ['multiUser', t('Several people from this base')],
      ['attachment', t('Pictures, documents and other files')],
  ]],
  [t('Other tables'), [
    ['link', t('Connects records with those of another table')], ['lookup', t('Shows a field of the linked records')], ['rollup', t('Calculates with a field of the linked records, such as a sum')],
      ['count', t('How many records are linked')],
  ]],
  [t('Calculated and filled in'), [
    ['formula', t('Calculates from other fields of the record')], ['autonumber', t('Counts up with every new record')], ['createdTime', t('When the record was made')], ['createdBy', t('Who made the record')],
    ['modifiedTime', t('When the record was last changed')], ['modifiedBy', t('Who changed the record last')], ['button', t('A button in every record')],
  ]],
];

export interface OfferedTypes { may: (type: FieldType) => boolean; /** Why some are missing. */ note: string | null }
/** Files can't become anything else, and what names the records needs a text of its own. `field` null: a new one. */
export function offeredTypes(field: FieldDescription | null, table: Pick<TableDescription, 'primaryFieldId'>): OfferedTypes {
  if (!field) return { may: () => true, note: null };
  if (field.type === 'attachment') return { may: (type) => type === 'attachment', note: t('Files can\'t become another type. Add a new field instead.') };
  if (field.id === table.primaryFieldId) return { may: (type) => NAMING_TYPES.has(type), note: t('This field names the records, so it needs a type with a text of its own.') };
  return { may: (type) => type !== 'attachment', note: null };
}
type Listed = { group: string; types: { type: FieldType; line: string }[] }[];
/** All types by group, or those whose name or line has all these words. Then those with the words in their name come first. */
export function searchTypes(text: string, may: (type: FieldType) => boolean): Listed {
  const groups = TYPE_GROUPS.map(([group, types]) => ({ group, types: types.filter(([type]) => may(type)).map(([type, line]) => ({ type, line })) })).filter(({ types }) => types.length > 0);
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return groups;
  const has = (said: string): boolean => words.every((word) => said.toLowerCase().includes(word));
  const all = groups.flatMap(({ types }) => types);
  const inName = all.filter(({ type }) => has(FIELD_NAMES[type]));
  const found = [...inName, ...all.filter((one) => !inName.includes(one) && has(`${FIELD_NAMES[one.type]} ${one.line}`))];
  return found.length > 0 ? [{ group: t('Found'), types: found }] : [];
}
