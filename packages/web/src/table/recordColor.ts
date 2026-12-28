import { itemsOf } from '../fields/look.ts';
import type { Known } from './TableData.ts';
import type { ListConfig } from './viewConfig.ts';

/** The colour that the view gives to this record. */
export function recordColor({ color }: Pick<ListConfig, 'color'>, record: Known | null | undefined): string | undefined {
  if (!color || !record) return undefined;
  if (color.by === 'conditions') return record.rule === null ? undefined : color.rules[record.rule]?.color;
  const [option] = itemsOf(record.fields[color.fieldId] as never);
  return typeof option === 'object' && 'color' in option ? option.color : undefined;
}
