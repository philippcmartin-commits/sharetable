import type { ExportProblem, ExportWishes, Field, Id } from '@sharetable/shared';
import { CSV_START, csvLine } from '../files/csv.ts';
import type { Gate } from '../gate.ts';
import type { Reading } from '../memory/stage.ts';
import { Eyes } from '../query/eyes.ts';
import { Turns } from '../query/turns.ts';
import type { RecordStore } from '../records/store.ts';
import { shownText } from './shown.ts';
import { exportText } from './values.ts';
import { mayExport, rightsOn } from './rights.ts';

/** Ends an export that is being written. */
export class ExportStopped extends Error {
  readonly problem: ExportProblem;
  constructor(problem: ExportProblem) { super(`The export was stopped: ${problem}`); this.problem = problem; } // no text
}
export interface Content {
  tableId: Id<'table'>; columns: readonly Field[]; ids: readonly Id<'record'>[]; wishes: ExportWishes;
  /** Fields that decide about the file, and `rightsOn` them at the start. */ fieldIds: readonly Id<'field'>[]; rights: string;
}

/**
 * The file in parts of a few milliseconds of work each. Each part asks for the rights again and reads the records as they are then:
 * one that was deleted or hidden since the start is left out. If the rules changed, the parts before may show too much, so everything stops.
 */
export async function* csvParts(store: RecordStore, openGate: () => Gate, content: Content, written: (part: { bytes: number; records: number }) => void): AsyncGenerator<Buffer> {
  const { tableId, columns, ids, wishes: { markFormulas, separator, asShown } } = content;
  const textOf = asShown ? shownText : exportText;
  const turns = new Turns();
  const part = (text: string, records: number): Buffer => {
    const bytes = Buffer.from(text);
    written({ bytes: bytes.length, records });
    return bytes;
  };
  yield part(CSV_START + csvLine(columns.map((field) => field.name), markFormulas, separator), 0);
  for (let at = 0; at < ids.length;) {
    await turns.next();
    const lines = store.read(tableId, (stage) => {
      const gate = openGate();
      const fields = sameFields(stage, gate, content);
      const eyes = new Eyes(stage, gate);
      const found: string[] = [];
      do {
        const record = stage.record(tableId, ids[at] as Id<'record'>);
        if (record && eyes.row(record)) found.push(csvLine(fields.map((field) => textOf(field, eyes.see(record, field), eyes.context)), markFormulas, separator));
        at += 1;
      } while (at < ids.length && !turns.due());
      return found;
    });
    yield part(lines.join(''), lines.length);
  }
}

/** The columns as they are now. Throws if the person may not see all of the file any more, or a column holds something else. */
export function sameFields(stage: Reading, gate: Gate, { tableId, columns, fieldIds, rights }: Pick<Content, 'tableId' | 'columns' | 'fieldIds' | 'rights'>): Field[] {
  mayExport(stage, gate, tableId);
  const fields = columns.flatMap(({ id, type }) => { const now = stage.schema.fields.get(id); return now?.type === type ? [now] : []; });
  if (fields.length < columns.length || rightsOn(stage, gate, tableId, fieldIds) !== rights) throw new ExportStopped('changed');
  return fields;
}
