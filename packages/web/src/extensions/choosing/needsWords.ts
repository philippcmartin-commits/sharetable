import { t } from '@sharetable/shared';
import type { Change, ExtensionManifest } from '@sharetable/shared';

type Needs = ExtensionManifest['needs'];
const WOULD: Readonly<Record<Change, (table: string) => string>> = {
  create: (table) => t('It would like to add records to “{table}”.', { table }), update: (table) => t('It would like to change records of “{table}”.', { table }),
  delete: (table) => t('It would like to delete records of “{table}”.', { table }),
};
const same = (one: unknown, other: unknown): boolean => JSON.stringify(one) === JSON.stringify(other);

/** What a version asks for that the one before didn't, first of all: whoever takes it decides about that. `before` null: everything is new. */
export function newNeeds(before: Needs | null, after: Needs): string[] {
  const words: string[] = [];
  for (const table of after.tables) {
    const old = before?.tables.find(({ key }) => key === table.key);
    if (!old) words.push(t('It needs a table for “{table}”.', { table: table.label }));
    for (const field of table.fields) {
      const known = old?.fields.find(({ key }) => key === field.key);
      const names = { field: field.label, table: table.label };
      if (!known) words.push(field.optional ? t('It can use a field for “{field}” of “{table}”.', names) : t('It needs a field for “{field}” of “{table}”.', names));
      else if (known.optional && !field.optional) words.push(t('It can no longer do without “{field}” of “{table}”.', names));
      if (known && !known.types.every((type) => field.types.includes(type))) words.push(t('Not every type of field fits “{field}” of “{table}” any more.', names));
      if (known?.many && !field.many) words.push(t('“{field}” of “{table}” takes only one field now.', names));
    }
    for (const change of table.may) if (!old?.may.includes(change)) words.push(WOULD[change](table.label));
  }
  return words;
}
/** What it does without from now on, and settings. */
export function otherNeeds(before: Needs | null, after: Needs): string[] {
  const words: string[] = [];
  for (const table of before?.tables ?? []) {
    const now = after.tables.find(({ key }) => key === table.key);
    if (!now) { words.push(t('It has no more use for a table for “{table}”.', { table: table.label })); continue; }
    for (const field of table.fields) if (!now.fields.some(({ key }) => key === field.key)) words.push(t('It has no more use for “{field}” of “{table}”.', { field: field.label, table: table.label }));
    if (table.may.some((change) => !now.may.includes(change))) words.push(t('It asks for less in “{table}”.', { table: table.label }));
  }
  for (const setting of after.settings) {
    const old = before?.settings.find(({ key }) => key === setting.key);
    if (!old) words.push(t('New setting: “{name}”.', { name: setting.label })); else if (!same(old, setting)) words.push(t('Changed setting: “{name}”.', { name: setting.label }));
  }
  for (const setting of before?.settings ?? []) if (!after.settings.some(({ key }) => key === setting.key)) words.push(t('Setting that is gone: “{name}”.', { name: setting.label }));
  return words;
}
