import type { ReadAttachment, ReadCell } from '@sharetable/shared';
import type { HostRecord } from './given.ts';

/** All files in a cell, also those that a lookup found. */
const filesIn = (value: ReadCell | undefined): ReadAttachment[] => (Array.isArray(value) ? (value as unknown[]).flatMap((item) => {
  if (typeof item !== 'object' || item === null) return [];
  if ('filename' in item) return [item as ReadAttachment];
  return 'linkedRecordId' in item && 'value' in item ? filesIn(item.value as ReadCell) : [];
}) : []);

/**
 * The records that the frame was told last, one entry for each open list. A file can only be asked for while it stands in one of them: not one that the frame made up,
 * not one of a record that has left its lists, and not one that was taken out of its cell.
 */
export class Handed {
  readonly #lists = new Map<number, { table: string; records: readonly HostRecord[] }>();
  told(list: number, table: string, records: readonly HostRecord[]): void { this.#lists.set(list, { table, records }); }
  left(list: number): void { this.#lists.delete(list); }
  /** The file, and the others of its cell. null: the frame doesn't have it. */
  find(table: string, recordId: string, fieldId: string, fileId: string): { file: ReadAttachment; all: readonly ReadAttachment[] } | null {
    for (const list of this.#lists.values()) {
      if (list.table !== table) continue;
      const fields = list.records.find(({ id }) => id === recordId)?.fields;
      const all = fields && Object.hasOwn(fields, fieldId) ? filesIn(fields[fieldId]) : [];
      const file = all.find(({ id }) => id === fileId);
      if (file) return { file, all };
    }
    return null;
  }
}
