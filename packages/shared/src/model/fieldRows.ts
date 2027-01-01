import type { Id } from './ids.ts';

/** So many fields fit beside each other in an open record. */
export const IN_A_ROW = 4;
type FieldId = Id<'field'>;
interface InRows { rows?: FieldId[][] | undefined }
/** The rows with these fields only. A row closes up, and one with nothing in it is gone. Spread it into a source: where nothing is left, nothing is said. */
export function rowsOf({ rows = [] }: InRows, isThere: (id: FieldId) => boolean): { rows?: FieldId[][] } {
  const left = rows.map((row) => row.filter(isThere)).filter((row) => row.length > 0);
  return left.length > 0 ? { rows: left } : {};
}
