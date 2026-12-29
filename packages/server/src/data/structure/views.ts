import { AppError, asksForUser, fieldsInShowing, fieldsInView, formProblem, newId, phrase, phraseCount, READ_ONLY_TYPES } from '@toastable/shared';
import type { BodyOf, Field, FieldType, FilterGroup, FormField, Id, Said, ViewConfig } from '@toastable/shared';
import { canStandBeside } from '../forms/beside.ts';
import { needFixedValues } from '../forms/publishing.ts';
import { automationsUsing, namesFor } from '../automations/uses.ts';
import type { Gate } from '../gate.ts';
import { needOwnPictures } from '../looks/rows.ts';
import { prepared } from '../memory/statements.ts';
import { refuseReadOnly } from '../records/request.ts';
import { viewRevision } from './describe.ts';
import { isReadable, isRuledInTrash } from './reach.ts';
import { missing, needRevision, nextPosition, notAllowed, openTable } from './request.ts';
import type { Builder, OpenTable, StructureContext } from './request.ts';
import { filterProblem } from './settle.ts';
import { seesView, VIEW, viewFrom } from './storedViews.ts';
import type { StoredView } from './storedViews.ts';

interface TablePlace { baseId: Id<'base'>; tableId: Id<'table'> }

const refuse = (message: Said, ...path: string[]): never => { throw new AppError('invalidValue', message, { path: ['config', ...path] }); };
const DATES: readonly FieldType[] = ['date', 'dateTime', 'createdTime', 'modifiedTime', 'formula', 'rollup'];

/** Everything the view works with exists, fits, and can be read by whoever saves it. */
function needFittingView({ store }: Pick<StructureContext, 'store'>, { gate }: Builder, { schema, table }: OpenTable, config: ViewConfig): void {
  const seen = (id: Id<'field'>): Field | undefined => (isReadable(gate, schema, id) ? schema.fields.get(id) : undefined);
  const own = (id: Id<'field'>): boolean => seen(id)?.tableId === table.id;
  if (![...fieldsInView(config)].every(own) || !config.fields.every((field) => own(field.fieldId))) refuse(phrase('The view uses a field that is not in this table'));
  const filter = (group: FilterGroup | null | undefined, inside: Id<'table'>): void => { const problem = group ? filterProblem(group, inside, seen) : null; if (problem) refuse(problem, 'filter'); };
  const typed = (id: Id<'field'> | null, types: readonly FieldType[], message: string): void => { const type = id ? seen(id)?.type : undefined; if (type && !types.includes(type)) refuse(message); };
  if (config.type === 'form') {
    const problem = formProblem(config.fields);
    if (problem) refuse(problem, 'fields');
    if (!mayFillIn(gate, table.id, config.fields, seen)) refuse(phrase('The form fills in a field that you cannot change'), 'fields');
    const found = store.lookAtBase(schema.id);
    if (!found) throw missing();
    try { needFixedValues(found.stage, gate, config.fields); } finally { found.release(); }
    for (const field of config.fields) {
      filter(field.showIf, table.id);
      const link = seen(field.fieldId);
      if (field.linkChoices) { if (link?.type === 'link') filter(field.linkChoices, link.options.tableId); else refuse(phrase('Only a link field offers records'), 'fields'); }
      if (field.linkShows) needBeside(link, seen(field.linkShows));
    }
    needOwnPictures(store.db, schema.id, config.look, ['config', 'look']);
    return;
  }
  filter(config.filter, table.id);
  if (!fieldsInShowing(config.fields).every(own)) refuse(phrase('The view uses a field that is not in this table'), 'fields');
  for (const { showIf } of config.fields) filter(showIf, table.id);
  if (config.color?.by === 'conditions') for (const rule of config.color.rules) filter(rule.filter, table.id);
  if (config.color?.by === 'option') typed(config.color.fieldId, ['singleSelect'], phrase('Colours need a single select field'));
  if (config.type === 'kanban') typed(config.stackFieldId, ['singleSelect', 'singleUser', 'link'], phrase('This field cannot make stacks'));
  if (config.type === 'kanban' || config.type === 'gallery') typed(config.coverFieldId, ['attachment'], phrase('The cover needs a field with files'));
  if (config.type === 'calendar' || config.type === 'timeline') { typed(config.startFieldId, DATES, phrase('A date field is needed')); typed(config.endFieldId, DATES, phrase('A date field is needed')); }
}

function needBeside(link: Field | undefined, shows: Field | undefined): void {
  if (link?.type !== 'link') refuse(phrase('Only a link field offers records'), 'fields');
  else if (shows?.tableId !== link.options.tableId || !canStandBeside(shows)) refuse(phrase('This field cannot stand beside the name'), 'fields');
}

/** What isn't asked is written for everyone who sends the form, also for people without a right to the field. So whoever decides the value needs that right. */
export const mayFillIn = (gate: Gate, tableId: Id<'table'>, fields: readonly FormField[], seen: (id: Id<'field'>) => Field | undefined): boolean =>
  fields.every(({ fieldId, asked }) => asked || (!READ_ONLY_TYPES.has(seen(fieldId)?.type ?? 'text') && gate.table(tableId).fields.get(fieldId) === 'editable'));

const mayManage = (open: OpenTable): boolean => open.access.permissions.has('view.manage');

/** `id`: where it is known beforehand, because other things name it already. */
export function createView(context: StructureContext, builder: Builder, { baseId, tableId }: TablePlace, input: BodyOf<'createView'>, id = newId('view')): { id: Id<'view'> } {
  refuseReadOnly(builder.gate);
  const open = openTable(context, builder, baseId, tableId, 'view.personal');
  if (!input.personal && !mayManage(open)) throw notAllowed(phrase('You can only make personal views'));
  if (input.personal && !builder.gate.userId) throw notAllowed();
  needFittingView(context, builder, open, input.config);
  prepared(context.db, 'INSERT INTO views (id, table_id, name, type, config, owner_id, locked, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    id, tableId, input.name, input.config.type, JSON.stringify(input.config), input.personal ? builder.gate.userId : null, input.locked ? 1 : 0, nextPosition(context.db, 'views', tableId), new Date(context.clock()).toISOString(),
  );
  context.store.viewsChanged(baseId);
  return { id };
}

/** A view the person may change. Shared ones need the right to manage views, personal ones belong to them. */
export function openView(context: StructureContext, builder: Builder, { baseId, tableId }: TablePlace, viewId: Id<'view'>): { open: OpenTable; view: StoredView } {
  refuseReadOnly(builder.gate);
  const open = openTable(context, builder, baseId, tableId, 'view.personal');
  const row = prepared(context.db, `${VIEW} WHERE id = ? AND table_id = ? AND deleted_at IS NULL`).get(viewId, tableId);
  const view = row && viewFrom(row);
  if (!view || !seesView(builder, view)) throw missing();
  if (view.ownerId === null && !mayManage(open)) throw notAllowed(phrase('You can only change your personal views'));
  return { open, view };
}
/** What decides which records are in a view. */
const inIt = (config: ViewConfig | null): string => (config && config.type !== 'form' ? JSON.stringify(config.filter) : 'form');
const asks = (config: ViewConfig | null): boolean => config !== null && config.type !== 'form' && config.filter !== null && asksForUser(config.filter);
const usedIn = (config: ViewConfig | null): Id<'field'>[] => (config ? [...fieldsInView(config)] : []);

/** What `changes` leaves out stays as it is. */
export function updateView(context: StructureContext, builder: Builder, place: TablePlace, viewId: Id<'view'>, changes: BodyOf<'updateView'>): void {
  const { open, view } = openView(context, builder, place, viewId);
  const { gate } = builder;
  const { name = view.name, personal = view.ownerId !== null, locked = view.locked } = changes;
  if (!personal && !mayManage(open)) throw notAllowed(phrase('You can only make personal views'));
  // The answer that this person got leaves out conditions on such a field. Saving it back would remove them for everyone.
  const isSecret = (id: Id<'field'>): boolean => (open.schema.fields.has(id) ? !isReadable(gate, open.schema, id) : !open.access.permissions.has('access.manage') && isRuledInTrash(context.db, id));
  // A field that they can't see keeps its own condition anyway.
  const showing = view.config && view.config.type !== 'form' ? fieldsInShowing(view.config.fields.filter(({ fieldId }) => !isSecret(fieldId))) : [];
  if ([...usedIn(view.config), ...showing].some(isSecret)) throw notAllowed(phrase('This view uses a field you cannot see, so you cannot change it'));
  needRevision(changes.ifRevision, () => viewRevision(context, builder, open, view));
  const config = changes.config ? newConfig(context, builder, open, view, changes.config, locked) : null;
  // From now on others fill it in as well.
  if (!personal && view.ownerId !== null && !config && view.config) needFittingView(context, builder, open, view.config);
  const save = (): void => {
    prepared(context.db, `UPDATE views SET name = ?, owner_id = ?, locked = ?${config ? ', type = ?, config = ?' : ''} WHERE id = ?`)
      .run(name, personal ? gate.userId : null, locked ? 1 : 0, ...(config ? [config.type, JSON.stringify(config)] : []), viewId);
  };
  const isOther = personal !== (view.ownerId !== null) || (config !== null && inIt(config) !== inIt(view.config));
  const users = isOther ? automationsUsing(context.db, place.baseId, [viewId]) : [];
  if (users.length > 0 && config && asks(config) && !asks(view.config)) {
    const names = namesFor(builder, place.baseId, users);
    throw new AppError('conflict', names ? phraseCount(users.length, 'The automation {names} uses this view, and an automation is nobody. So the view cannot ask for the current user. Make another view for that',
      'The automations {names} use this view, and an automation is nobody. So the view cannot ask for the current user. Make another view for that', { names })
      : phraseCount(users.length, 'An automation uses this view, and an automation is nobody. So the view cannot ask for the current user. Make another view for that',
        '{count} automations use this view, and an automation is nobody. So the view cannot ask for the current user. Make another view for that'), { path: ['config', 'filter'] });
  }
  if (users.length > 0 && context.automations) context.automations.switching(place.baseId, context.automations.usingView(place.baseId, viewId), save); else save();
  context.store.viewsChanged(place.baseId);
}
function newConfig(context: StructureContext, builder: Builder, open: OpenTable, view: StoredView, wanted: ViewConfig, staysLocked: boolean): ViewConfig {
  const unseen = (view.config?.type !== 'form' ? view.config?.fields ?? [] : []).filter((column) => !isReadable(builder.gate, open.schema, column.fieldId));
  if (view.locked && staysLocked && JSON.stringify(wanted) !== JSON.stringify(withoutColumns(view.config, new Set(unseen.map((column) => column.fieldId))))) throw new AppError('conflict', 'This view is locked');
  needFittingView(context, builder, open, wanted);
  // Columns the person doesn't know about keep their settings.
  return wanted.type === 'form' ? wanted : { ...wanted, fields: [...wanted.fields, ...unseen] };
}
const withoutColumns = (config: ViewConfig | null, hidden: ReadonlySet<string>): ViewConfig | null =>
  (config && config.type !== 'form' ? { ...config, fields: config.fields.filter((column) => !hidden.has(column.fieldId)) } as ViewConfig : config);

export function removeView(context: StructureContext, builder: Builder, place: TablePlace, viewId: Id<'view'>): void {
  const { view } = openView(context, builder, place, viewId);
  const shared = Number(prepared(context.db, 'SELECT count(*) AS n FROM views WHERE table_id = ? AND owner_id IS NULL AND deleted_at IS NULL').get(place.tableId)?.['n']);
  if (view.ownerId === null && shared < 2) throw new AppError('conflict', 'A table keeps at least one shared view');
  if (automationsUsing(context.db, place.baseId, [viewId]).length > 0) context.automations?.finish(place.baseId);
  prepared(context.db, 'UPDATE views SET deleted_at = ? WHERE id = ?').run(new Date(context.clock()).toISOString(), viewId);
  context.store.viewsChanged(place.baseId);
}
