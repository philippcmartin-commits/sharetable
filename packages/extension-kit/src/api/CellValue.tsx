import type { ReactNode } from 'react';
import type { CellLook, FrameField, ReadCell } from '@sharetable/shared';
import { useTable } from './around.ts';
import type { RecordItem } from './useRecords.ts';
import { isCellError, itemText, itemsOf } from './values.ts';
import type { Item } from './values.ts';

function one(look: CellLook, item: Item, key: number): ReactNode {
  const text = itemText(look, item);
  if (isCellError(item)) return <span key={key} className="st-error" title={item.message}>{text}</span>;
  if (typeof item === 'object') return <span key={key} className="st-chip" data-hue={'color' in item ? item.color : undefined}>{text}</span>;
  switch (look.as) {
    case 'checkbox': return <span key={key} role="img" aria-label="Checked">{text}</span>;
    case 'rating': return <span key={key} role="img" aria-label={`${text} of ${look.max}`}>{'★'.repeat(Math.max(0, Math.min(10, Math.trunc(Number(item) || 0))))}</span>;
    case 'longText': return <span key={key} className="st-long">{text}</span>;
    default: return <span key={key}>{text}</span>;
  }
}
const Value = ({ look, value }: { look: CellLook; value: ReadCell | undefined }) => {
  const items = itemsOf(value);
  return items.length === 0 ? null : <span className="st-value">{items.map((item, index) => one(look, item, index))}</span>;
};
const OfRecord = ({ record, field }: { record: RecordItem; field: string }) => {
  const found = useTable(record.table).fields.find((candidate) => candidate.handle === field);
  return found ? <Value look={found.look} value={record.fields[field]} /> : null;
};
/** Draws the value of any field as the app does: `<CellValue record={task} field="due" />`, or a value of its own with `<CellValue field={field} value={value} />`. */
export function CellValue(props: { record: RecordItem; field: string } | { field: FrameField; value: ReadCell | undefined }) {
  return 'record' in props ? <OfRecord {...props} /> : <Value look={props.field.look} value={props.value} />;
}
