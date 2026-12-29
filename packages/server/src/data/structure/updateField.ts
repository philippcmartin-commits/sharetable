import { AppError, isWorkedOut, NAMING_TYPES, phrase, READ_ONLY_TYPES, t, tCount } from '@toastable/shared';
import type { BodyOf, CellProblem, Field, FieldUpdate, Id } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import type { Gate } from '../gate.ts';
import { fieldWarnings } from '../dependencies/warnings.ts';
import { standingDefault } from '../records/defaults.ts';
import type { Memory } from '../memory/memory.ts';
import type { LinkField } from '../memory/schema.ts';
import { Stage } from '../memory/stage.ts';
import { needOwnType } from '../syncs/limits.ts';
import { linkWarnings } from '../viewLinks/warnings.ts';
import { clearCells, convertCells, dropLinks, fillModified, mayNarrow, narrowCells, trimLinks, writeCells, writeLinks } from './convert.ts';
import type { Conversion } from './convert.ts';
import { carriedDefault, isSameDefault, lostWarning, namesFor, settleDefault, writeDefault } from './defaults.ts';
import { fieldRevision } from './describe.ts';
import { addReverse, checkSaved, freshSchema, needOtherSide, nameWarnings, settlingFor, writeField } from './fields.ts';
import type { FieldPlace } from './fields.ts';
import { needAbove } from './above.ts';
import { guardsWarning, isReadable, needRuleRights, needSources, needWholeDefinition, readInFull } from './reach.ts';
import { fieldIn, needFreeName, needRevision, needWholeTable, notAllowed, openTable } from './request.ts';
import type { Builder, OpenTable, StructureContext } from './request.ts';
import { settleField } from './settle.ts';

const MOST_PROBLEMS = 100;

/** Carries the answer of a dry run out of the transaction, which is then undone. */
class DryRun extends Error {
  readonly answer: FieldUpdate;
  constructor(answer: FieldUpdate) { super('Dry run'); this.answer = answer; } // no text
}

/**
 * What the request leaves out stays as it is. With `dryRun` nothing is saved, but the answer says what would be lost.
 * Without `acceptLoss` a change that loses something is refused, so that nobody loses values without having been told.
 */
export function updateField(context: StructureContext, builder: Builder, place: FieldPlace, { field: wanted, dryRun, ifRevision, acceptLoss, open: opens }: BodyOf<'updateField'>): FieldUpdate {
  const { baseId, tableId, fieldId } = place;
  const open = openTable(context, builder, baseId, tableId, 'schema.manage');
  const before = fieldIn(open, fieldId);
  needWholeDefinition(builder.gate, open.schema, before);
  needRevision(ifRevision, () => fieldRevision(context.db, builder.gate, open.schema, before));
  const { name = before.name, description = before.description, content } = wanted;
  const begins = standingDefault(context.db, before, open.schema.defaults.get(fieldId));
  const setsDefault = wanted.default !== undefined && !isSameDefault(wanted.default, begins);
  if (setsDefault && open.access.fields.get(fieldId) !== 'editable') throw notAllowed(phrase('You cannot edit this field, so you cannot change its default value'));
  try {
    return context.store.structure(baseId, (db, now) => {
      if (wanted.name !== undefined) needFreeName(db, 'fields', tableId, name, fieldId);
      const after = content ? settleField(settlingFor(db, builder.gate, open.schema, tableId, fieldId, before, new Set()), { name, description, ...content }) : { ...before, name, description };
      needOwnType(db, before, after);
      const sameMeaning = before.type === after.type && meaningOf(before) === meaningOf(after);
      if (!sameMeaning || setsDefault) needRuleRights(db, builder.gate, open.schema, [fieldId]);
      const withReverse = (content?.options as { withReverse?: boolean } | undefined)?.withReverse !== false;
      // As the field was before the first write, for what the default means in the new one.
      const old = begins && !sameMeaning ? stageOf({ db, memory: context.store.memory, open, nowMs: context.clock() }) : null;
      const conversion = sameMeaning ? null : change({ db, memory: context.store.memory, now, gate: builder.gate, open, nowMs: context.clock(), withReverse }, before, after);
      if (!conversion) writeField(db, after);
      const last = conversion?.field ?? after;
      const warnings = sameMeaning ? [] : [...checkSaved(db, builder.gate, baseId, last), ...nameWarnings(db, before, last)];
      // With other options but the same type, a field that people fill in keeps its values. Only a link can point somewhere else.
      if (!sameMeaning && (isOtherType(before, after) || READ_ONLY_TYPES.has(after.type))) warnings.push(...needAbove(db, builder.gate, freshSchema(db, baseId), new Set([fieldId])));
      if (wanted.default !== undefined) writeDefault(db, fieldId, settleDefault(last, wanted.default, namesFor(db, builder.gate, open.schema, begins)));
      else if (!sameMeaning && open.schema.defaults.has(fieldId)) {
        // Without `begins` it only named people who are gone, and they would make no sense in another type.
        const { next, lost } = old && begins ? carriedDefault(old, builder.gate, before, last, begins) : { next: null, lost: false };
        writeDefault(db, fieldId, next);
        if (lost) warnings.push(lostWarning(next));
      }
      const { problems, inTrash, unlinked } = conversion ?? NOTHING_LOST;
      if (inTrash > 0) warnings.push(tCount(inTrash, 'A record in the trash loses its value too.', '{count} records in the trash lose their values too.'));
      if (unlinked) {
        const table = open.schema.tables.get(unlinked.tableId)?.name ?? phrase('the linked table', {});
        warnings.push(t('The field "{name}" in {table} will no longer be a link either. It keeps the names of the records as text.', { name: unlinked.name, table }));
      }
      if (isOtherType(before, after) || mayNarrow(before, after)) warnings.push(...guardsWarning(db, fieldId));
      if (!sameMeaning) warnings.push(...fieldWarnings(context.store, builder, open.schema, [fieldId], 'changed'));
      else if (name !== before.name) warnings.push(...fieldWarnings(context.store, builder, open.schema, [fieldId], 'renamed'));
      if (!sameMeaning) { const { shown, leftOut } = linkWarnings(context.store, builder, open.schema, freshSchema(db, baseId)); warnings.push(...shown, ...leftOut); }
      const answer = { warnings, problems: problems.slice(0, MOST_PROBLEMS), problemCount: problems.length, loses: problems.length > 0 || inTrash > 0 || unlinked !== null };
      if (dryRun) throw new DryRun(answer);
      if (answer.loses && !acceptLoss) throw new AppError('conflict', 'This change would lose something. Send it with "dryRun" to see what, and with "acceptLoss" to save it all the same', { path: ['acceptLoss'] });
      return { value: answer, rewritten: conversion?.rewritten ?? [] };
    }, builder.gate.userId, { actor: builder.gate.actor, open: opens });
  } catch (error) {
    if (error instanceof DryRun) return error.answer;
    throw error;
  }
}

/** Whether people are told that they were put in changes no value and no right. */
const meaningOf = ({ type, options }: Field): string => (type === 'singleUser' || type === 'multiUser' ? '' : JSON.stringify(options));

/** The base as it is before the first write: the old type, the old names and the old links. */
function stageOf({ db, memory, open: { schema }, nowMs }: Pick<Change, 'db' | 'memory' | 'open' | 'nowMs'>): Stage {
  const hold = memory.inside(schema.id);
  if (!hold) throw new Error(`Base ${schema.id} is gone`);
  return new Stage(db, hold, nowMs);
}

interface Change { db: Database; memory: Memory; now: string; nowMs: number; gate: Gate; open: OpenTable; withReverse: boolean }
/** `inTrash`: cells of records there that lose something. `unlinked`: the field on the other side, if it stops being a link as well. */
interface Loss { problems: CellProblem[]; inTrash: number; unlinked: Field | null }
interface Changed extends Loss { field: Field; rewritten: Id<'table'>[] }
const NOTHING_LOST: Loss = { problems: [], inTrash: 0, unlinked: null };

function change(work: Change, before: Field, after: Field): Changed {
  const { db, open: { schema, table, access }, gate } = work;
  const otherType = isOtherType(before, after);
  if (!otherType && !mayNarrow(before, after)) {
    writeField(db, after);
    // The history doesn't go back for ever, so what is known already is only given up for another choice of fields.
    const fills = (after.type === 'modifiedTime' || after.type === 'modifiedBy') && !sameWatched(before, after);
    if (fills) fillModified(db, after);
    // A button that opens nothing any more has no addresses either.
    const empties = isWorkedOut(before) && !isWorkedOut(after);
    if (empties) clearCells(db, table.id, after.id);
    return { ...NOTHING_LOST, field: after, rewritten: fills || empties ? [table.id] : [] };
  }
  needWholeTable({ access });
  if (!READ_ONLY_TYPES.has(before.type) && access.fields.get(before.id) !== 'editable') throw notAllowed(phrase('You cannot edit this field, so you cannot change its values'));
  if (otherType) needPossible(work, before, after);
  // Someone who sees some of the links would lose one of them to a hidden one, without knowing why.
  else if (after.type === 'link') needWholeTable({ access: gate.table(after.options.tableId) });

  const stage = stageOf(work);
  if (!otherType) {
    const conversion = narrowCells(stage, table, before, after);
    writeField(db, after);
    if (after.type === 'link') trimLinks(db, after, conversion.changed); else writeCells(db, after.id, conversion.changed);
    // The other side of a link loses the same links.
    return { ...conversion, unlinked: null, rewritten: after.type === 'link' ? [table.id, after.options.tableId] : [table.id] };
  }

  const conversion = convertCells(stage, gate, table, before, after);
  const reverse = before.type === 'link' && before.options.reverseFieldId ? schema.fields.get(before.options.reverseFieldId) : undefined;
  const other = reverse && asText(stage, gate, reverse as LinkField);
  if (before.type === 'link') dropLinks(db, before);
  else clearCells(db, table.id, before.id);
  if (other) { writeField(db, other.field); writeCells(db, other.field.id, other.all); }
  let field = conversion.field;
  writeField(db, field);
  if (field.type === 'link') { writeLinks(db, field, conversion.all); if (work.withReverse) field = addReverse(db, gate, field, work.now); }
  else if (field.type === 'modifiedTime' || field.type === 'modifiedBy') fillModified(db, field);
  else if (!READ_ONLY_TYPES.has(field.type)) writeCells(db, field.id, conversion.all);
  const touched = [table.id, ...(reverse ? [reverse.tableId] : []), ...(field.type === 'link' ? [field.options.tableId] : [])];
  return { field, problems: conversion.problems, inTrash: conversion.inTrash, unlinked: reverse ?? null, rewritten: [...new Set(touched)] };
}

const isOtherType = (before: Field, after: Field): boolean => before.type !== after.type || (before.type === 'link' && after.type === 'link' && before.options.tableId !== after.options.tableId);
const watchedBy = (field: Field): string => JSON.stringify(field.type === 'modifiedTime' || field.type === 'modifiedBy' ? field.options.watchedFieldIds?.toSorted() ?? null : null);
const sameWatched = (before: Field, after: Field): boolean => watchedBy(before) === watchedBy(after);

/** When a link becomes something else, the field on its other side keeps the names as text. */
function asText(stage: Stage, gate: Gate, reverse: LinkField): Conversion {
  const table = stage.schema.tables.get(reverse.tableId);
  if (!table) throw new Error(`Table ${reverse.tableId} is gone`);
  const { id, tableId, name, description } = reverse;
  return convertCells(stage, gate, table, reverse, { id, tableId, name, description, type: 'longText', options: { rich: false } });
}

function needPossible({ gate, open: { schema, table } }: Change, before: Field, after: Field): void {
  // The files would be lost, and nothing else can become a file.
  if (before.type === 'attachment' || after.type === 'attachment') throw new AppError('conflict', 'A field with files cannot become another type, nor the other way round. Add a new field instead');
  if (table.primaryFieldId === before.id && !NAMING_TYPES.has(after.type)) throw new AppError('conflict', 'This field names the records, so it needs a type with a text of its own');
  const reverse = before.type === 'link' && before.options.reverseFieldId ? schema.fields.get(before.options.reverseFieldId) : undefined;
  if (reverse) {
    needOtherSide(gate, schema, reverse);
    // The other side keeps the names of these records as text.
    if (table.primaryFieldId && !isReadable(gate, schema, table.primaryFieldId)) throw notAllowed(phrase('You cannot see the names of the records in this table'));
  }
  // A lookup is cut for each reader. What is written down is not.
  if (before.type === 'lookup') {
    const sources = { fields: new Set<Id<'field'>>(), tables: new Set<Id<'table'>>() };
    readInFull(schema, before.id, sources);
    needSources(gate, schema, sources, new Set());
  }
  // Names are only looked up, or written down, where the person sees all of them.
  for (const link of [before, after]) {
    if (link.type !== 'link') continue;
    const access = gate.table(link.options.tableId);
    const primary = schema.tables.get(link.options.tableId)?.primaryFieldId;
    needWholeTable({ access });
    if (primary && (access.fields.get(primary) ?? 'hidden') === 'hidden') throw notAllowed(phrase('You cannot see the names of the linked records'));
  }
}
