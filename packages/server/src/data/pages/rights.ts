import { AppError, fieldsInFilter, phrase } from '@toastable/shared';
import type { Id, PageConfig, Permission, Said } from '@toastable/shared';
import { inARow } from '../../language/said.ts';
import { usedVersion } from '../extensions/stored.ts';
import { lackingForForm, needFixedValues, seesFixedValues } from '../forms/index.ts';
import { needOwnPictures } from '../looks/rows.ts';
import { prepared } from '../memory/statements.ts';
import type { BaseSchema } from '../memory/schema.ts';
import type { Reading } from '../memory/stage.ts';
import { isOpenInTrash, isReadable, isReadableInFull, isRuledInTrash } from '../structure/reach.ts';
import { missing } from '../structure/request.ts';
import { mayFillIn } from '../structure/views.ts';
import { schemaOf } from './building.ts';
import type { PageRequest } from './building.ts';
import { buttonsOf, pagesNamed, partsOf } from './parts.ts';
import type { Part } from './parts.ts';

type Rights = Pick<PageRequest, 'store' | 'baseId' | 'gate'>;
type Path = Part['path'];
type FormPage = Extract<PageConfig, { type: 'form' }>;
type ExtensionPage = Extract<PageConfig, { type: 'extension' }>;

/** Every field a page names, with its table. */
function named(schema: BaseSchema, page: PageConfig): { id: Id<'field'>; tableId: Id<'table'> | null; path: Path }[] {
  return partsOf(page).flatMap((part) => part.fields.flatMap(({ fieldId, linkChoices, linkShows, path }) => {
    const link = schema.fields.get(fieldId);
    const target = link?.type === 'link' ? link.options.tableId : null;
    return [{ id: fieldId, tableId: part.tableId, path }, ...(linkChoices ? [...fieldsInFilter(linkChoices)].map((id) => ({ id, tableId: target, path: [...path, 'linkChoices'] })) : []),
      ...(linkShows ? [{ id: linkShows, tableId: target, path: [...path, 'linkShows'] }] : [])];
  }));
}

/** What was deleted counts as gone for everyone, except if a rule hid it before. */
const isSecret = (request: Rights, id: Id<'field'>): boolean => {
  const schema = schemaOf(request);
  return schema.fields.has(id) ? !isReadable(request.gate, schema, id) : isRuledInTrash(request.store.db, id) && !managesTrashed(request, id);
};
/** Whether the person is told what a page says about this field. Once it is deleted for good, nobody knows any more whether a rule hid it. */
export const mayTell = (request: Rights, id: Id<'field'>): boolean => {
  const schema = schemaOf(request);
  return schema.fields.has(id) ? isReadable(request.gate, schema, id) : isOpenInTrash(request.store.db, id) || managesTrashed(request, id);
};
function managesTrashed({ store: { db }, gate }: Rights, id: Id<'field'>): boolean {
  const tableId = prepared(db, 'SELECT table_id FROM fields WHERE id = ?').get(id)?.['table_id'] as Id<'table'> | undefined;
  return tableId !== undefined && gate.table(tableId).permissions.has('access.manage');
}

/** The answer that this person got leaves out what a page says about fields they can't see. Saving it back would remove that for everyone, and then the page shows more. */
function needWholePage(request: Rights, before: PageConfig | null): void {
  if (!before) return;
  const schema = schemaOf(request);
  const closed = partsOf(before).some(({ tableId }) => schema.tables.has(tableId) && !request.gate.table(tableId).permissions.has('record.read'));
  if (closed || named(schema, before).some(({ id }) => isSecret(request, id))) throw new AppError('notAllowed', 'This page uses a field or a table you cannot see, so you cannot change it');
}

/**
 * Everything that a draft names exists here, and the person can read it. What was in the draft before may be gone by now: it stays until
 * somebody takes it out, and is told as a problem meanwhile.
 */
export function needOwnReach(request: Rights, { before, draft, interfaceId }: { before: PageConfig | null; draft: PageConfig; /** null: an extension in a base. */ interfaceId: Id<'interface'> | null }): void {
  const { store: { db }, gate, baseId } = request;
  needWholePage(request, before);
  const schema = schemaOf(request);
  const known = new Set<string>(before ? [
    ...partsOf(before).map((part) => part.tableId), ...named(schema, before).map((one) => one.id),
    ...pagesNamed(before).map((one) => one.pageId), ...buttonsOf(before).flatMap((one) => one.automationId ?? []),
  ] : []);
  const refuse = (path: Path, what: keyof typeof UNKNOWN): never => { throw new AppError('invalidValue', UNKNOWN[what], { path: ['draft', ...path] }); };
  for (const { tableId, path } of partsOf(draft)) {
    if (schema.tables.has(tableId) ? !gate.table(tableId).permissions.has('record.read') : !known.has(tableId)) refuse([...path, 'tableId'], 'table');
  }
  for (const { id, tableId, path } of named(schema, draft)) {
    const field = schema.fields.get(id);
    if (field ? field.tableId !== tableId || !isReadable(gate, schema, id) : !known.has(id)) refuse(path, 'field');
  }
  if (draft.type === 'form') { needFillIn(request, schema, draft); needOwnPictures(db, baseId, draft.look, ['draft', 'look']); }
  if (draft.type === 'extension') needExtension(request, before, draft);
  const isThere = (sql: string, id: string, inside: string | null): boolean => known.has(id) || prepared(db, sql).get(id, inside) !== undefined;
  for (const { path, pageId } of pagesNamed(draft)) if (!isThere('SELECT 1 FROM pages WHERE id = ? AND interface_id = ? AND deleted_at IS NULL', pageId, interfaceId)) refuse(path, 'page');
  for (const [index, { automationId }] of buttonsOf(draft).entries()) {
    if (automationId && !isThere('SELECT 1 FROM automations WHERE id = ? AND base_id = ? AND deleted_at IS NULL', automationId, baseId)) refuse(['buttons', index, 'automationId'], 'automation');
  }
}

/** Only what is published in this workspace. The answer is the same for an extension of another workspace and for one that was never published. */
function needExtension({ store: { db }, baseId }: Rights, before: PageConfig | null, { extensionId, version }: ExtensionPage): void {
  if (extensionId === null || (before?.type === 'extension' && before.extensionId === extensionId && before.version === version) || usedVersion(db, baseId, { extensionId, version })) return;
  throw new AppError('invalidValue', 'The page uses an extension or a version that is not published here', { path: ['draft', 'extensionId'] });
}

/** What a form writes without asking. Whoever decides it could write it themselves, and sees the people and records in it. */
function needFillIn(request: Rights, schema: BaseSchema, { tableId, fields }: FormPage): void {
  const there = fields.filter(({ fieldId }) => schema.fields.has(fieldId));
  if (!mayFillIn(request.gate, tableId, there, (id) => schema.fields.get(id))) throw new AppError('invalidValue', 'The form fills in a field that you cannot change', { path: ['draft', 'fields'] });
  looking(request, (stage) => { needFixedValues(stage, request.gate, there); });
}
function looking<T>({ store, baseId }: Rights, work: (stage: Reading) => T): T {
  const found = store.lookAtBase(baseId);
  if (!found) throw missing();
  try { return work(found.stage); } finally { found.release(); }
}

const SAID: Partial<Record<Permission, Said>> = {
  'record.create': phrase('create records', {}), 'record.update': phrase('change records', {}), 'record.delete': phrase('delete records', {}), 'comment.create': phrase('write comments', {}),
};
const UNKNOWN = {
  table: phrase('The page uses a table that does not exist, or that you cannot see'), field: phrase('The page uses a field that does not exist, or that you cannot see'),
  page: phrase('The page uses a page that does not exist, or that you cannot see'), automation: phrase('The page uses an automation that does not exist, or that you cannot see'),
};
/**
 * A page hands out what it shows and allows to everybody with a role on the interface. So whoever publishes it needs all of that themselves,
 * through the base (decision 002). Says the first table where something is missing, and all that is missing there.
 */
export function needPublishRights(request: Rights, page: PageConfig): void {
  const refusal = publishRefusal(request, page);
  if (refusal) throw new AppError('notAllowed', refusal.message, { path: refusal.path });
}
export function publishRefusal(request: Rights, page: PageConfig): { message: Said; path: Path } | null {
  const schema = schemaOf(request);
  for (const part of partsOf(page)) {
    const table = schema.tables.get(part.tableId);
    if (!table) continue;
    if (!request.gate.table(table.id).permissions.has('record.read')) return { message: phrase('You cannot publish this page, because it uses a table you cannot open'), path: ['draft', ...part.path] };
    const lacks = lackingFor(request, schema, part);
    if (lacks.length > 0) return { message: phrase('You cannot publish this page, because in the table “{name}” you cannot {lacks}', { name: table.name, lacks: inARow(lacks) }), path: ['draft', ...part.path] };
  }
  const lacking = page.type === 'form' ? looking(request, (stage) => lackingForForm(stage, request.gate, { tableId: page.tableId, form: page })) : null;
  if (lacking !== null) return { message: lacking, path: ['draft', 'fields'] };
  const written = buttonsOf(page).flatMap(({ set = [] }) => set.flatMap(({ fieldId, to }) => (to?.is === 'value' ? [{ fieldId, value: to.value }] : [])));
  const seesPeople = written.length === 0 || looking(request, (stage) => seesFixedValues(stage, request.gate, written));
  return seesPeople ? null : { message: phrase('A button writes a person that you cannot see, so you cannot publish it'), path: ['draft', 'buttons'] };
}
function lackingFor({ gate }: Rights, schema: BaseSchema, part: Part): Said[] {
  const access = gate.table(part.tableId);
  // What is gone gives nothing. It is told as a problem.
  const live = part.fields.filter(({ fieldId }) => schema.fields.get(fieldId)?.tableId === part.tableId);
  const lacks: Said[] = [];
  if (access.recordFilters !== null) lacks.push(phrase('see all records', {}));
  if (live.some(({ fieldId }) => !isReadable(gate, schema, fieldId))) lacks.push(phrase('see all fields of the page', {}));
  else if (!live.every(({ fieldId, linkChoices, linkShows }) => readsBehind(gate, schema, [fieldId, ...(linkChoices ? fieldsInFilter(linkChoices) : []), ...(linkShows ? [linkShows] : [])]))) {
    lacks.push(phrase('see everything that its links and lookups show', {}));
  }
  if (live.some(({ fieldId, written }) => written && access.fields.get(fieldId) !== 'editable')) lacks.push(phrase('change all fields that can be changed on the page', {}));
  const needed: [boolean, Permission][] = [[part.create, 'record.create'], [part.update, 'record.update'], [part.delete, 'record.delete'], [part.comment, 'comment.create']];
  return [...lacks, ...needed.flatMap(([isGiven, permission]) => (isGiven && !access.permissions.has(permission) ? [SAID[permission] ?? permission] : []))];
}
/** Names of linked records are shown on a page without a role on the other table, and so is what lookups bring from there. */
const readsBehind = (gate: Rights['gate'], schema: BaseSchema, ids: readonly Id<'field'>[]): boolean => ids.every((id) => !schema.fields.has(id) || isReadableInFull(gate, schema, id));
