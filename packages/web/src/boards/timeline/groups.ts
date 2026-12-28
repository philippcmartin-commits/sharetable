import { t } from '@sharetable/shared';
import type { BaseDescription, ListGroup, TableDescription } from '@sharetable/shared';
import { textOf } from '../../fields/format.ts';
import { itemsOf, lookOf } from '../../fields/look.ts';
import type { ListConfig } from '../../table/viewConfig.ts';
import type { Part } from './lanes.ts';

/** The innermost groups of a list, each with the names of those around it: "Film, In progress". */
export function partsOf(groups: readonly ListGroup[], order: Extract<ListConfig, { type: 'timeline' }>['group'], table: TableDescription, base: BaseDescription): Part[] {
  const fields = order.flatMap(({ fieldId }) => { const field = table.fields.find(({ id }) => id === fieldId); return field ? [{ field, look: lookOf(field, base) }] : []; });
  const path: { label: string; hue: string | undefined }[] = [];
  return groups.flatMap(({ level, value, start, count }): Part[] => {
    const known = fields[level];
    const items = itemsOf(value);
    const [first] = items;
    const text = !known ? '' : known.look.as === 'checkbox' ? t('{where}: {message}', { where: known.field.name, message: first === true ? t('yes') : t('no') }) : items.map((item) => textOf(item, known.look)).join(', ');
    path.length = level;
    path[level] = { label: text || (known ? t('No {field}', { field: known.field.name }) : t('No value')), hue: typeof first === 'object' && 'color' in first ? first.color : undefined };
    return level === fields.length - 1 ? [{ key: String(start), label: path.map(({ label }) => label).join(', '), hue: path[level]?.hue, start, count }] : [];
  });
}
