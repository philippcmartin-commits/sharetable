import { readable, t } from '@sharetable/shared';
import type { FieldDescription, FieldType, Id, Writing } from '@sharetable/shared';
import { pickColumns } from './columns.ts';
import type { ImportRow, NewColumn } from './columns.ts';

const ROWS = 20;
/** A column of the preview, and the column of the file that it comes from. */
interface Shown { source: number; heading: string; type: FieldType; options?: unknown }
export const newShown = (columns: readonly NewColumn[]): Shown[] => columns.map(({ source, name, type }) => ({ source, heading: name.trim() || t('Column {number}', { number: source + 1 }), type }));
export const existingShown = (mapping: readonly (Id<'field'> | null)[], fields: readonly FieldDescription[]): Shown[] => mapping.flatMap((fieldId, source) => {
  const field = fields.find(({ id }) => id === fieldId);
  return field ? [{ source, heading: field.name, type: field.type, options: field.options }] : [];
});
/** The first rows as the server will read them, so a wrong guess can be seen before importing. */
export function previewOf(rows: readonly ImportRow[], shown: readonly Shown[], writings: readonly Writing[]): { headings: string[]; types: FieldType[]; options: unknown[]; rows: string[][] } {
  const sources = shown.map(({ source }) => source);
  return {
    headings: shown.map(({ heading }) => heading), types: shown.map(({ type }) => type), options: shown.map(({ options }) => options),
    rows: rows.slice(0, ROWS).map(({ values }) => pickColumns(values, sources).map((value, at) => {
      const [column, writing] = [shown[at], writings[sources[at] ?? -1]];
      return column && writing ? readable(column.type, value, writing) : value;
    })),
  };
}
