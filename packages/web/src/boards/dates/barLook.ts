import type { BaseDescription, ReadCell, TableDescription } from '@sharetable/shared';
import { textOf, timeText } from '../../fields/format.ts';
import { itemsOf } from '../../fields/look.ts';
import { recordColor } from '../../table/recordColor.ts';
import type { ListConfig } from '../../table/viewConfig.ts';
import { cardFields, filled, namerOf } from '../cards/cardFields.ts';
import type { Dated } from './spans.ts';
import { spanText } from './useDates.ts';
import type { DatedItem } from './useDates.ts';

export interface BarText {
  name: string; /** When it begins, if it has a time. */ time: string; /** The visible fields in one line. */ more: string; hue: string | undefined;
  /** Everything, for the tooltip and for screen readers. */ whole: string;
}
/** Makes the words of a bar out of its record. There is one line, so the fields follow the name as text. */
export function barTexts(table: TableDescription, base: BaseDescription, config: ListConfig, dated: Dated): (item: DatedItem) => BarText {
  const { start, end } = dated;
  const fields = cardFields(table, base, config, [start.field.id, end?.field.id ?? null]);
  const nameOf = namerOf(table, base);
  return ({ record, span }) => {
    const name = nameOf(record.fields);
    const texts = filled(fields, record.fields).slice(0, 8).map(({ field, look }) => {
      const items = itemsOf(record.fields[field.id] as ReadCell);
      return { field, text: look.as === 'checkbox' ? field.name : items.map((item) => textOf(item, look)).join(', ').slice(0, 80) };
    });
    const time = start.hasTime && start.timeZone ? timeText(span.start, start.hour12, start.timeZone) : '';
    const whole = [`${name}, ${time ? `${time}, ` : ''}${spanText(span)}`, ...texts.map(({ field, text }) => `${field.name}: ${text}`)].join('\n');
    return { name, time, more: texts.map(({ text }) => text).join(' · ').slice(0, 140), hue: recordColor(config, record), whole };
  };
}
