import { baseLookSchema, fieldsInFilter, fieldsInView, isGroup, SCOPED_PERMISSIONS } from '@toastable/shared';
import type { BaseDescription, BaseLook, Field, FieldDefault, FieldDescription, FilterGroup, Id, Permission, Scope, ScopedPermission, TableAccess, TableDescription, ViewConfig, ViewDescription, WorkspaceSummary } from '@toastable/shared';
import type { Database } from '../../db/open.ts';
import { toShownFormula } from '../../formula/rename.ts';
import type { Gate } from '../gate.ts';
import type { BaseSchema, TableSchema } from '../memory/schema.ts';
import { prepared } from '../memory/statements.ts';
import { placesIn } from '../extensions/places.ts';
import { readLook } from '../looks/rows.ts';
import { storedInterfaces } from '../pages/stored.ts';
import { revisionOf } from '../revision.ts';
import { syncedTable } from '../syncs/places.ts';
import { toldDefault } from './defaults.ts';
import { isOpenInTrash, seesWholeBase } from './reach.ts';
import { missing } from './request.ts';
import { shownAs } from './shownAs.ts';
import type { Builder, OpenTable, StructureContext } from './request.ts';
import { seesView, VIEW, viewFrom } from './storedViews.ts';
import type { StoredView } from './storedViews.ts';

type Seen = (id: Id<'field'>) => Field | undefined;
const scoped = (permissions: ReadonlySet<Permission>): ScopedPermission[] => SCOPED_PERMISSIONS.filter((one) => permissions.has(one));
const allAt = ({ may }: Pick<Builder, 'may'>, scope: Scope): ScopedPermission[] => SCOPED_PERMISSIONS.filter((one) => may(one, scope));
/** A role on one table is enough to open the base. */
export const opensBase = ({ db }: Pick<StructureContext, 'db'>, builder: Pick<Builder, 'gate' | 'may'>, id: Id<'base'>): boolean => allAt(builder, { level: 'base', id }).length > 0
  || prepared(db, 'SELECT id FROM tables WHERE base_id = ? AND deleted_at IS NULL').all(id).some((row) => builder.gate.table(row['id'] as Id<'table'>).permissions.size > 0);

/** Whether somebody has a role on any workspace, base or table. With interfaces alone they haven't. */
export const isInside = (context: Pick<StructureContext, 'db'>, builder: Pick<Builder, 'gate' | 'may'>): boolean =>
  prepared(context.db, 'SELECT id FROM workspaces WHERE deleted_at IS NULL').all().some((row) => allAt(builder, { level: 'workspace', id: row['id'] as Id<'workspace'> }).length > 0)
  || prepared(context.db, 'SELECT b.id FROM bases b JOIN workspaces w ON w.id = b.workspace_id WHERE b.deleted_at IS NULL AND w.deleted_at IS NULL').all().some((row) => opensBase(context, builder, row['id'] as Id<'base'>));

const lookOf = (stored: unknown): { look?: BaseLook } => { const look = readLook(baseLookSchema, stored); return look ? { look } : {}; };
/** Whoever has nothing but interfaces learns neither what the base is called nor its workspace: both can say something about others. */
export function listWorkspaces(context: StructureContext, builder: Builder): WorkspaceSummary[] {
  const { db } = context;
  return prepared(db, 'SELECT id, name FROM workspaces WHERE deleted_at IS NULL ORDER BY position, id').all().flatMap((row) => {
    const id = row['id'] as Id<'workspace'>;
    const bases = prepared(db, 'SELECT id, name, look FROM bases WHERE workspace_id = ? AND deleted_at IS NULL ORDER BY position, id').all(id)
      .map((base) => ({ id: base['id'] as Id<'base'>, name: String(base['name']), ...lookOf(base['look']) })).flatMap((base): WorkspaceSummary['bases'] => {
        if (opensBase(context, builder, base.id)) return [{ ...base, ...(builder.may('access.manage', { level: 'base', id: base.id }) ? { manages: true } : {}) }];
        return storedInterfaces(db, base.id).some((one) => builder.may('record.read', { level: 'interface', id: one.id })) ? [{ id: base.id, name: '', onlyInterfaces: true }] : [];
      });
    const permissions = allAt(builder, { level: 'workspace', id });
    if (permissions.length === 0 && bases.length === 0) return [];
    const isInside = permissions.length > 0 || bases.some((base) => !base.onlyInterfaces);
    return [{ id, name: isInside ? String(row['name']) : '', permissions, bases }];
  });
}

export function readBase(context: StructureContext, builder: Builder, id: Id<'base'>): BaseDescription {
  const { db, store } = context;
  const schema = store.memory.schema(id);
  if (!schema || !opensBase(context, builder, id)) throw missing();
  const row = prepared(db, 'SELECT name, look, workspace_id FROM bases WHERE id = ?').get(id);
  const seen = seenBy(builder.gate, schema);
  const tables = [...schema.tables.values()].filter((table) => builder.gate.table(table.id).permissions.size > 0).map((table) => describeTable(context, builder, schema, table, seen));
  const permissions = allAt(builder, { level: 'base', id });
  const whole = permissions.includes('access.manage') && seesWholeBase(builder.gate, schema);
  const arrived = whole && prepared(db, 'SELECT 1 FROM arrival_reports WHERE base_id = ?').get(id) !== undefined;
  const extensions = permissions.includes('record.read') ? placesIn(db, id) : [];
  return {
    id, name: String(row?.['name']), ...lookOf(row?.['look']), timeZone: schema.timeZone, workspaceId: row?.['workspace_id'] as Id<'workspace'>, permissions, tables,
    ...(extensions.length > 0 ? { extensions } : {}), ...(whole ? { whole } : {}), ...(arrived ? { arrived } : {}),
  };
}

export const seenBy = (gate: Gate, schema: BaseSchema): Seen => (fieldId) => {
  const field = schema.fields.get(fieldId);
  return field && (gate.table(field.tableId).fields.get(fieldId) ?? 'hidden') !== 'hidden' ? field : undefined;
};

/** What of a table is seen through the door of `gate`, without its name, which not every door tells. */
/** `all`: every field there is, for the look of lookups. */
export function describeContent(gate: Gate, table: TableSchema, seen: Seen, all: Seen): Pick<TableDescription, 'id' | 'permissions' | 'primaryFieldId' | 'fields'> {
  const access = gate.table(table.id);
  const fields = table.fields.filter((field) => seen(field.id)).map((field): FieldDescription => {
    const shown = describeField(field, seen);
    const shows = field.type === 'lookup' && !seen(field.options.targetFieldId) ? looksOnly(shownAs(field, all), gate.door.via === 'page') : undefined;
    return { ...shown, ...(shows ? { shows } : {}), access: access.fields.get(field.id) === 'editable' ? 'editable' : 'readOnly', revision: revisionOfShown(shown) };
  });
  return { id: table.id, permissions: scoped(access.permissions), primaryFieldId: table.primaryFieldId && seen(table.primaryFieldId) ? table.primaryFieldId : null, fields };
}
/** Through a page all options can be named: whoever published it may read the field behind. In the base only those in the cells, which bring their name along. */
const looksOnly = (field: Field | undefined, isTold: boolean): Field | undefined =>
  (field && !isTold && (field.type === 'singleSelect' || field.type === 'multiSelect') ? { ...field, options: { ...field.options, options: [] } } : field);
function describeTable({ db }: StructureContext, builder: Builder, schema: BaseSchema, table: TableSchema, seen: Seen): TableDescription {
  const access = builder.gate.table(table.id);
  const description = String(prepared(db, 'SELECT description FROM tables WHERE id = ?').get(table.id)?.['description']);
  const views = access.permissions.has('record.read')
    ? prepared(db, `${VIEW} WHERE table_id = ? AND deleted_at IS NULL ORDER BY position, id`).all(table.id).map(viewFrom).filter((view) => seesView(builder, view)) : [];
  const tests = testsFor(db, access, table, seen);
  const content = describeContent(builder.gate, table, seen, (id) => schema.fields.get(id));
  const fields = content.fields.map((field): FieldDescription => {
    const begins = toldDefault(db, builder.gate, schema, field);
    return begins ? { ...field, default: begins, revision: revisionOfShown(field, begins) } : field;
  });
  const sync = syncedTable(db, builder.gate, table.id, (id) => seen(id) !== undefined);
  return { ...content, fields, name: table.name, description, views: views.map((view) => describeView(view, tests)), ...(sync ? { sync } : {}) };
}

/** Who is asked for it before a change sees the whole field, so it is the same one that `describeField` tells. */
export const fieldRevision = (db: Database, gate: Gate, schema: BaseSchema, field: Field): string => revisionOfShown(describeField(field, seenBy(gate, schema)), toldDefault(db, gate, schema, field));
export const revisionOfShown = ({ name, description, type, options }: Field, begins?: FieldDefault): string => revisionOf({ name, description, type, options, ...(begins ? { default: begins } : {}) });

function describeField(field: Field, seen: Seen): Field & { incomplete?: true } {
  const nameOf = (id: string): string | null => seen(id as Id<'field'>)?.name ?? null;
  const shown = (id: Id<'field'>): boolean => seen(id) !== undefined;
  const told = (stored: string) => { const formula = toShownFormula(stored, nameOf); return { formula, isWhole: !/\{fld[A-Za-z0-9]{14}\}/.test(formula) }; };
  const { id, tableId, name, description, type } = field;
  const next = (options: object, incomplete: boolean) => ({ id, tableId, name, description, type, options, ...(incomplete ? { incomplete: true } : {}) }) as Field & { incomplete?: true };
  switch (field.type) {
    case 'formula': { const { formula, isWhole } = told(field.options.formula); return next({ ...field.options, formula }, !isWhole); }
    case 'button': {
      const { address } = field.options;
      if (!address) return field;
      const { formula, isWhole } = told(address.formula);
      return next({ ...field.options, address: { ...address, formula } }, !isWhole);
    }
    case 'lookup': case 'rollup': case 'count': {
      const filter = withoutHidden(field.options.filter, shown);
      const needed = [field.options.linkFieldId, ...(field.type === 'count' ? [] : [field.options.targetFieldId])];
      return next({ ...field.options, filter }, filter !== field.options.filter || !needed.every(shown));
    }
    case 'link': { const { reverseFieldId } = field.options; return reverseFieldId && !shown(reverseFieldId) ? next({ ...field.options, reverseFieldId: null }, true) : field; }
    case 'modifiedTime': case 'modifiedBy': {
      const watched = field.options.watchedFieldIds;
      return watched && !watched.every(shown) ? next({ ...field.options, watchedFieldIds: watched.filter(shown) }, true) : field;
    }
    default: return field;
  }
}

/** The same object if nothing had to go. Even the operator of a hidden condition would say something about the field. */
export function withoutHidden(filter: FilterGroup | null, shown: (id: Id<'field'>) => boolean): FilterGroup | null {
  if (!filter || [...fieldsInFilter(filter)].every(shown)) return filter;
  const items = filter.items.flatMap((item): FilterGroup['items'] => {
    if (!isGroup(item)) return shown(item.fieldId) ? [item] : [];
    const inner = withoutHidden(item, shown);
    return inner && inner.items.length > 0 ? [inner] : [];
  });
  return { match: filter.match, items };
}

/** `known`: readable, or gone for everyone. `told`: the same, but not if a rule hid it before it was gone. `shown`: readable. */
type Tests = Record<'known' | 'told' | 'shown', (id: Id<'field'>) => boolean>;
function testsFor(db: Database, { permissions }: Pick<TableAccess, 'permissions'>, table: TableSchema, seen: Seen): Tests {
  // Fields in the trash count as gone for everyone, not as hidden, so they block no view.
  const live = new Set(table.fields.map((field) => field.id));
  const known = (id: Id<'field'>): boolean => !live.has(id) || seen(id) !== undefined;
  // But what a view says about them can still be a secret.
  return { known, told: (id) => known(id) && (live.has(id) || permissions.has('access.manage') || isOpenInTrash(db, id)), shown: (id) => seen(id) !== undefined };
}
export const viewRevision = ({ db }: StructureContext, { gate }: Builder, { schema, table, access }: OpenTable, view: StoredView): string =>
  describeView(view, testsFor(db, access, table, seenBy(gate, schema))).revision;

/** The settings of a view as this person gets them. null: they don't learn that it is there, or it can't be read any more. */
export function configFor(db: Database, gate: Gate, schema: BaseSchema, view: StoredView): ViewConfig | null {
  const table = schema.tables.get(view.tableId);
  const access = gate.table(view.tableId);
  if (!table || !view.config || !access.permissions.has('record.read') || !seesView({ gate }, view)) return null;
  const { told, shown } = testsFor(db, access, table, seenBy(gate, schema));
  return cut(view.config, told, shown);
}
export function describedView(db: Database, gate: Gate, schema: BaseSchema, view: StoredView): ViewDescription | null {
  const table = schema.tables.get(view.tableId);
  return table ? describeView(view, testsFor(db, gate.table(view.tableId), table, seenBy(gate, schema))) : null;
}
function describeView(view: StoredView, { known, told, shown }: Tests): ViewDescription {
  const { id, name, config, locked } = view;
  const about = { id, name, personal: view.ownerId !== null, locked };
  if (!config) return { ...about, revision: revisionOf({ ...about, config }), state: 'broken', config: null };
  const complete = config.type === 'form' ? config.fields.every((field) => known(field.fieldId)) && [...fieldsInView(config)].every(known) : [...fieldsInView(config)].every(known);
  const reveals = config.type !== 'form' && config.mayReveal && view.ownerId === null;
  const cutConfig = cut(config, told, shown);
  // It works, but whoever saved it would lose a condition.
  const isWhole = cutConfig.type === 'form' || !cutConfig.fields.some(({ showIf }) => showIf?.items.length === 0);
  return { ...about, revision: revisionOf({ ...about, config: cutConfig }), state: complete ? (isWhole ? 'complete' : 'partial') : reveals ? 'partial' : 'blocked', config: cutConfig };
}

/** Without conditions in it: the server decides, because this person can't see a field that it uses. If one is gone for everybody, nothing is hidden any more. */
export const DECIDED_HERE: FilterGroup = { match: 'all', items: [] };
type Column = Exclude<ViewConfig, { type: 'form' }>['fields'][number];
function cutShowing(column: Column, known: (id: Id<'field'>) => boolean, shown: (id: Id<'field'>) => boolean): Column {
  const { showIf, ...rest } = column;
  if (!showIf || [...fieldsInFilter(showIf)].every(shown)) return column;
  return [...fieldsInFilter(showIf)].every(known) ? rest : { ...rest, showIf: DECIDED_HERE };
}
function cut(config: ViewConfig, known: (id: Id<'field'>) => boolean, shown: (id: Id<'field'>) => boolean): ViewConfig {
  if (config.type === 'form') {
    const fits = (filter: FilterGroup | null, test: (id: Id<'field'>) => boolean): boolean => !filter || [...fieldsInFilter(filter)].every(test);
    return { ...config, fields: config.fields.filter((field) => shown(field.fieldId)).map((field) => ({
      ...field, showIf: fits(field.showIf, known) ? field.showIf : null, linkChoices: fits(field.linkChoices, shown) ? field.linkChoices : null, ...(field.linkShows && !shown(field.linkShows) ? { linkShows: undefined } : {}),
    })) };
  }
  const sort = config.sort.filter((one) => known(one.fieldId));
  const { color } = config;
  const colors = color?.by === 'option' ? (known(color.fieldId) ? color : null)
    : color ? { ...color, rules: color.rules.filter((rule) => [...fieldsInFilter(rule.filter)].every(known)) } : null;
  const rest = { filter: withoutHidden(config.filter, known), sort, color: colors, fields: config.fields.filter((column) => shown(column.fieldId)).map((column) => cutShowing(column, known, shown)) };
  if (config.type === 'grid' || config.type === 'timeline') return { ...config, ...rest, group: config.group.filter((level) => known(level.fieldId)) };
  if (config.type === 'kanban' || config.type === 'gallery') return { ...config, ...rest, coverFieldId: config.coverFieldId && known(config.coverFieldId) ? config.coverFieldId : null };
  return { ...config, ...rest };
}
