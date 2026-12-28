import { READ_ONLY_TYPES, t } from '@sharetable/shared';
import type { FieldDescription, FieldType } from '@sharetable/shared';
import type { IconName } from '../parts/Icon.tsx';

export const FIELD_ICONS: Readonly<Record<FieldType, IconName>> = {
  text: 'text', longText: 'longText', number: 'number', currency: 'currency', percent: 'percent', duration: 'clock', rating: 'star', checkbox: 'checkbox', singleSelect: 'select', multiSelect: 'multiSelect',
  date: 'calendar', dateTime: 'calendar', singleUser: 'person', multiUser: 'people', attachment: 'clip', url: 'link', email: 'mail', phone: 'phone', link: 'records', lookup: 'lookup', rollup: 'sum', count: 'sum',
  formula: 'formula', autonumber: 'number', button: 'button', createdTime: 'clock', modifiedTime: 'clock', createdBy: 'person', modifiedBy: 'person',
};
/** What people call them. */
export const FIELD_NAMES: Readonly<Record<FieldType, string>> = {
  text: t('Text'), longText: t('Long text'), number: t('Number'), currency: t('Currency'), percent: t('Percent'), duration: t('Duration'), rating: t('Rating'),
  checkbox: t('Checkbox'), singleSelect: t('Single choice'), multiSelect: t('Several choices'),
  date: t('Date'), dateTime: t('Date and time'), singleUser: t('Person'), multiUser: t('People'), attachment: t('Files'), url: t('Web address'),
  email: t('Email'), phone: t('Phone|number'), link: t('Link to records'), lookup: t('Lookup'), rollup: t('Rollup'), count: t('Count'),
  formula: t('Formula'), autonumber: t('Automatic number'), button: t('Button'), createdTime: t('Created at'), modifiedTime: t('Changed at'), createdBy: t('Created by'), modifiedBy: t('Changed by'),
};

/** The person may change it, and its values are not calculated. */
export const isWritable = (field: Pick<FieldDescription, 'type' | 'access'>): boolean => field.access === 'editable' && !READ_ONLY_TYPES.has(field.type);
