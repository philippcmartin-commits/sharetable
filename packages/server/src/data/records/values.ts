import { AppError, phrase, READ_ONLY_TYPES } from '@toastable/shared';
import type { Field, Id, StoredCell, StoredRecord } from '@toastable/shared';
import { takeWaiting, uploaderOf } from '../attachments/waiting.ts';
import { convertToCell } from '../cells/convert.ts';
import type { TextLookups } from '../cells/convert.ts';
import { MAX_ITEMS, validateCell } from '../cells/validate.ts';
import type { Gate } from '../gate.ts';
import type { LinkField, TableSchema } from '../memory/schema.ts';
import type { Stage } from '../memory/stage.ts';
import { prepared } from '../memory/statements.ts';
import { linkedIds, reverseOf, setLinks } from './links.ts';
import { addOptions } from './options.ts';
import { keepUnseen } from './order.ts';
import type { Sight } from './sight.ts';
import { isKnownPerson } from './textLookups.ts';

type RecordId = Id<'record'>;
export type Path = (string | number)[];
export type SentFields = Readonly<Record<Id<'field'>, unknown>>;
export type Cells = Map<Id<'field'>, StoredCell>;
/** What the functions here need of a request. */
export interface Writing {
  stage: Stage; gate: Gate; sight: Sight; lookups: TextLookups; convertText: boolean;
  /** Records of this request. Whether one may be linked is only known at its end, because a condition can read a formula of it. */ justMade?: ReadonlySet<RecordId>;
}

/** Adds the place in the request to an error that doesn't name one. */
function at<T>(path: Path, work: () => T): T {
  try { return work(); } catch (error) {
    if (error instanceof AppError && !error.path) throw new AppError(error.code, error.said, { path });
    throw error;
  }
}
export const unknownField = (path: Path): AppError => new AppError('notFound', 'This field does not exist', { path });
export const noChange = (path: Path): AppError => new AppError('notAllowed', 'You can read this field but not change it', { path });

/** Every sent field exists, is visible and may be written. A hidden one answers like one that doesn't exist. */
export function checkFields({ stage, sight }: Writing, table: TableSchema, sent: SentFields, path: Path, matching: ReadonlySet<Id<'field'>> = new Set()): void {
  for (const id of Object.keys(sent) as Id<'field'>[]) {
    const access = stage.schema.fields.get(id)?.tableId === table.id ? sight.field(table.id, id) : 'hidden';
    if (access === 'hidden') throw unknownField([...path, id]);
    if (access === 'readOnly' && !matching.has(id)) throw noChange([...path, id]);
  }
}

/** Sent values as cells, without looking at the record they go to. New options are added if the person may change fields. */
export function readValues(writing: Writing, sent: SentFields, path: Path): Cells {
  const cells: Cells = new Map();
  for (const [id, value] of Object.entries(sent) as [Id<'field'>, unknown][]) {
    cells.set(id, at([...path, id], () => {
      const cell = readValue(writing, id, value);
      const field = fieldOf(writing.stage, id);
      if (field.type === 'link') for (const linked of (cell ?? []) as RecordId[]) mustSeeLink(writing, field, linked);
      return cell;
    }));
  }
  return cells;
}
function readValue({ stage, gate, sight, lookups, convertText }: Writing, id: Id<'field'>, value: unknown): StoredCell {
  const field = fieldOf(stage, id);
  // Looking a record up by the name that a stranger sent would tell them which names there are.
  if (!convertText || (field.type === 'link' && gate.actor.kind === 'viewLink')) return validateCell(field, value);
  const first = convertToCell(field, value, stage.context, lookups);
  if ('cell' in first) return first.cell;
  if ((field.type !== 'singleSelect' && field.type !== 'multiSelect') || !sight.may(field.tableId, 'schema.manage')) throw new AppError('invalidValue', 'This option does not exist');
  addOptions(stage, field, first.newOptions);
  const second = convertToCell(fieldOf(stage, id), value, stage.context, lookups);
  if ('cell' in second) return second.cell;
  throw new Error(`New options of field ${id} were not found after adding them`);
}
function fieldOf(stage: Stage, id: Id<'field'>): Field {
  const field = stage.schema.fields.get(id);
  if (!field) throw new Error(`Field ${id} is missing`);
  return field;
}
function mustSeeLink({ stage, sight }: Writing, field: LinkField, id: RecordId): void {
  const linked = stage.record(field.options.tableId, id);
  if (!linked || !sight.link(linked)) throw new AppError('notFound', 'A linked record does not exist');
}
/** Asked for what a cell gets in addition, because a page may offer fewer records than it shows. The answer is that of a hidden record. */
function mustOffer({ stage, sight, justMade }: Writing, field: LinkField, id: RecordId): void {
  const isOffered = (): boolean => { const linked = stage.record(field.options.tableId, id); return linked !== undefined && sight.offered(field, linked); };
  if (justMade?.has(id)) { stage.checkAtEnd(() => { if (!isOffered()) throw new AppError('notAllowed', 'The new record would not be one of those to choose from here'); }); return; }
  if (!isOffered()) throw new AppError('notFound', 'A linked record does not exist');
}

/** Writes cells into a record that exists in the transaction. Checks what depends on this record: people, files and hidden links. */
export function writeCells(writing: Writing, record: StoredRecord, cells: Cells, path: Path): void {
  const { stage, gate } = writing;
  for (const [id, cell] of cells) {
    at([...path, id], () => {
      const field = fieldOf(stage, id);
      if (READ_ONLY_TYPES.has(field.type)) throw new Error(`Field ${id} is filled by the server`);
      if (field.type === 'link') { setLinks(stage, field, record.id, withHidden(writing, field, record.id, (cell ?? []) as RecordId[])); return; }
      if (field.type === 'singleUser' || field.type === 'multiUser') mustExist(record, id, cell, (user) => isKnownPerson(stage, gate, user as Id<'user'>), phrase('This person does not exist'));
      if (field.type === 'attachment') {
        const isHere = (file: string): boolean => isFileOf(stage, file, record.id, id) || takeWaiting(stage.db, { id: file, recordId: record.id, fieldId: id, uploader: uploaderOf(gate) });
        mustExist(record, id, cell, isHere, phrase('This file does not exist'));
      }
      stage.setCell(record.tableId, record.id, id, cell, true);
    });
  }
}
/** Entries that are in the cell already may stay, for example someone who left. */
function mustExist(record: StoredRecord, fieldId: Id<'field'>, cell: StoredCell, exists: (id: string) => boolean, message: string): void {
  const before = new Set([record.cells[fieldId] ?? []].flat() as string[]);
  for (const id of [cell ?? []].flat() as string[]) if (!before.has(id) && !exists(id)) throw new AppError('notFound', message);
}
/** A file belongs to one cell. In another one it would get around the rules of the first. */
const isFileOf = (stage: Stage, id: string, recordId: RecordId, fieldId: Id<'field'>): boolean =>
  prepared(stage.db, 'SELECT 1 FROM attachments WHERE id = ? AND record_id = ? AND field_id = ?').get(id, recordId, fieldId) !== undefined;

/** The saved links plus those the person can't see. If a "single" field on either side is taken by a hidden record, saving is refused. */
function withHidden(writing: Writing, field: LinkField, recordId: RecordId, saved: readonly RecordId[]): RecordId[] {
  const { stage, sight } = writing;
  const before = linkedIds(stage, field, recordId);
  const had = new Set(before);
  for (const id of saved) if (!had.has(id)) mustOffer(writing, field, id);
  // Taking a link away empties the other side, too, so it has to be one that could be written there.
  const kept = new Set(saved);
  for (const id of before) {
    const linked = kept.has(id) ? undefined : stage.record(field.options.tableId, id);
    if (linked && sight.link(linked) && sight.closes(field, linked)) throw new AppError('notAllowed', 'You can read this field but not change it');
  }
  const hidden = new Set(before.filter((id) => { const linked = stage.record(field.options.tableId, id); return !linked || !sight.link(linked); }));
  // A cell that grew through the other side can still be edited, but it only gets shorter.
  if (saved.length > Math.max(MAX_ITEMS, before.length - hidden.size)) throw new AppError('invalidValue', phrase('At most {most} entries', { most: String(MAX_ITEMS) }));
  const isHiddenHolder = (id: RecordId): boolean => { const holder = stage.record(field.tableId, id); return !holder || !(sight.row(holder) || sight.link(holder)); };
  const used = (): never => { throw new AppError('conflict', 'This field is already used'); };
  if (field.options.single && hidden.size > 0 && saved.length > 0) return used();
  const reverse = reverseOf(stage, field);
  if (reverse?.options.single) {
    for (const id of saved) if (!had.has(id) && linkedIds(stage, reverse, id).some(isHiddenHolder)) return used();
  }
  return keepUnseen(before, saved, (id) => hidden.has(id));
}
