import type { FieldType } from './fields.ts';

/** What the foot of a column or the head of a group can say about all its records. */
export const SUMMARIES = ['filled', 'empty', 'unique', 'sum', 'average', 'median', 'min', 'max', 'checked', 'unchecked'] as const;
export type Summary = (typeof SUMMARIES)[number];
/** What a field shows in the end: that of its target for a lookup, of its result for a formula or rollup. */
export type SummaryShape = 'number' | 'date' | 'checkbox' | 'other';
export const summariesOf = (shape: SummaryShape): readonly Summary[] => {
  switch (shape) {
    case 'number': return ['sum', 'average', 'median', 'min', 'max', 'filled', 'empty', 'unique'];
    case 'date': return ['min', 'max', 'filled', 'empty', 'unique'];
    case 'checkbox': return ['checked', 'unchecked'];
    case 'other': return ['filled', 'empty', 'unique'];
  }
};
const PLAIN: Partial<Record<FieldType, SummaryShape>> = {
  number: 'number', currency: 'number', percent: 'number', duration: 'number', rating: 'number', count: 'number', autonumber: 'number',
  date: 'date', dateTime: 'date', createdTime: 'date', modifiedTime: 'date', checkbox: 'checkbox',
};
/** For fields whose shape doesn't depend on their options. A button has no summaries at all. */
export const plainShape = (type: FieldType): SummaryShape => PLAIN[type] ?? 'other';
