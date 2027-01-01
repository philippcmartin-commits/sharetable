import { NEVER_BY_LINK, buttonInField, READ_ONLY_TYPES, fieldsInFilter } from '@toastable/shared';
import type { Door, Field, FieldAccess, FilterGroup, Id, Permission, ScopedPermission, TableAccess } from '@toastable/shared';
import type { AccessField } from '../data/access/rows.ts';
import type { SyncLimits } from '../data/syncs/limits.ts';
import { rightsAt, unboundOnPages } from './decide.ts';
import type { Rights } from './decide.ts';
import { combined, openPage } from './page.ts';
import type { PageDoor } from './page.ts';
import type { Reader } from './reader.ts';
import { EVERYTHING, fieldAccessIn, lessOpen, openInBoth, sightOf } from './sight.ts';
import type { Sight } from './sight.ts';
import { accountOf } from './who.ts';
import type { Who } from './who.ts';

const closedTable = (tableId: Id<'table'>): TableAccess => ({ tableId, permissions: new Set(), fields: new Map(), recordFilters: [], doorFilter: null });

/** Rules for this actor on a table, seen through a door with these rights. For the base those on the table itself. */
export function rulesAt(reader: Reader, who: Who, rights: Pick<Rights, 'roles' | 'noRules'>, tableId: Id<'table'>): Sight {
  if (rights.noRules) return EVERYTHING;
  const { fields, records } = reader.rules(tableId);
  const planned = who.planned?.(tableId) ?? [];
  return sightOf({ userId: who.person?.userId ?? null, groupIds: who.person?.groupIds ?? new Set(), roles: rights.roles }, { fields, records: planned.length > 0 ? [...records, ...planned] : records });
}
/** Through a page the role on the interface counts as the role, but managing access on the interface is no way past the rules. */
export const rulesOnPage = (reader: Reader, who: Who, { roles }: Rights, tableId: Id<'table'>): Sight => rulesAt(reader, who, { roles, noRules: unboundOnPages(reader, who, tableId) }, tableId);
/**
 * Whoever changes a link changes the field on its other side as well. So a rule that closes that one for the person, even only for
 * changes, protects this side too. Their role on the other table doesn't matter. A token changes no link to a table that it can't read, also
 * where only its owner can. `rights`: of the door, null for the base.
 */
export function openOnOtherSide(reader: Reader, who: Who, rights: Rights | null, { type, options }: AccessField): boolean {
  if (type !== 'link') return true;
  const { tableId, reverseFieldId } = options as Extract<Field, { type: 'link' }>['options'];
  if (isOutOfReach(reader, who, tableId)) return false;
  if (!reverseFieldId || !reader.liveFields(tableId).some((field) => field.id === reverseFieldId)) return true;
  const direct = rights ? null : rightsAt(reader, who, { level: 'table', id: tableId });
  const sight = rights ? rulesOnPage(reader, who, rights, tableId) : direct && rulesAt(reader, who, direct, tableId);
  return !sight || fieldAccessIn(sight, reverseFieldId) === 'editable';
}
/** The actor itself is cut there, whatever role the person has. */
function isOutOfReach(reader: Reader, who: Who, tableId: Id<'table'>): boolean {
  const place = reader.livePlace({ level: 'table', id: tableId });
  return place !== null && who.limit('record.read', place) !== null;
}
const recordFilters = (sight: Sight): TableAccess['recordFilters'] => sight.filters?.map((one) => one.filter) ?? null;

export function tableAccess(reader: Reader, who: Who, door: Door, tableId: Id<'table'>): TableAccess {
  return withSync(reader.syncLimits(tableId), door.via === 'page' ? throughPage(reader, who, door, tableId) : throughBase(reader, who, tableId));
}
/** The copy of a table of another base takes only those changes that its sync brings back, from Owners too. */
function withSync(limits: SyncLimits | null, access: TableAccess): TableAccess {
  if (!limits) return access;
  // A token that only adds knows just what it can fill.
  if (access.addsOnly) return limits.mayCreate ? { ...access, fields: new Map([...access.fields].filter(([id]) => limits.fields.get(id) !== false)) } : closedTable(access.tableId);
  const taken = new Set<Permission>([...(limits.mayCreate ? [] : ['record.create'] as const), ...(limits.mayDelete ? [] : ['record.delete'] as const)]);
  return {
    ...access, permissions: new Set([...access.permissions].filter((permission) => !taken.has(permission))),
    fields: new Map([...access.fields].map(([id, one]) => [id, limits.fields.get(id) === false ? lessOpen(one, 'readOnly') : one])),
    ...(access.doorActs ? { doorActs: { writes: new Set([...access.doorActs.writes].filter((id) => limits.fields.get(id) !== false)), deletes: access.doorActs.deletes && limits.mayDelete } } : {}),
  };
}

function throughBase(reader: Reader, who: Who, tableId: Id<'table'>): TableAccess {
  const rights = rightsAt(reader, who, { level: 'table', id: tableId });
  if (!rights) return closedTable(tableId);
  const permissions = rights.all();
  // A custom role may contain "delete" or "change the structure" without "read". Then no field and no record is open.
  if (!permissions.has('record.read')) return addingOnly(reader, who, tableId, permissions) ?? { ...closedTable(tableId), permissions };
  const sight = rulesAt(reader, who, rights, tableId);
  const chosen = who.chosen(tableId);
  const withoutFiles = chosen !== null && !chosen.has('files');
  const most: FieldAccess = permissions.has('record.update') || permissions.has('record.create') ? 'editable' : 'readOnly';
  return {
    tableId, permissions, recordFilters: recordFilters(sight), doorFilter: null,
    fields: new Map(reader.liveFields(tableId).map((field) => [
      field.id, lessOpen(most === 'editable' && !(withoutFiles && field.type === 'attachment') && openOnOtherSide(reader, who, null, field) ? most : 'readOnly', fieldAccessIn(sight, field.id)),
    ])),
    ...(chosen && !chosen.has('comments') ? { withoutComments: true } : {}), ...(withoutFiles ? { withoutFiles } : {}),
  };
}
/**
 * A token that may add here but not read. Only the fields that it can fill are there, so nothing else of the table is named to it. The owner
 * has to be able to read: otherwise this would open fields that a role with "create" alone keeps closed. null: it isn't such a token.
 */
function addingOnly(reader: Reader, who: Who, tableId: Id<'table'>, permissions: ReadonlySet<Permission>): TableAccess | null {
  const userId = who.person?.userId;
  if (!userId || !who.chosen(tableId) || !permissions.has('record.create')) return null;
  const own = throughBase(reader, accountOf(reader, userId), tableId);
  if (!own.permissions.has('record.read')) return null;
  const canFill = (field: AccessField): boolean =>
    own.fields.get(field.id) === 'editable' && !READ_ONLY_TYPES.has(field.type) && field.type !== 'attachment' && openOnOtherSide(reader, who, null, field);
  return {
    ...closedTable(tableId), permissions: new Set<Permission>(['record.create']), addsOnly: { recordFilters: own.recordFilters },
    fields: new Map(reader.liveFields(tableId).filter(canFill).map((field) => [field.id, 'editable'])),
  };
}

/**
 * Whether a stranger may write into this field where the page lets readers do so. A link that takes only one record says that it is taken, also by a record that a
 * rule hides. So it stays closed as soon as there is such a rule for the table behind it.
 */
function isForStrangers(reader: Reader, who: Who, rights: Rights, { type, options }: AccessField): boolean {
  if (NEVER_BY_LINK.has(type)) return false;
  if (type !== 'link') return true;
  const { single, tableId } = options as Extract<Field, { type: 'link' }>['options'];
  return !single || rulesOnPage(reader, who, rights, tableId).filters === null;
}

/** Exactly what the page has, as far as the role on the interface and the rules allow it. */
function throughPage(reader: Reader, who: Who, door: PageDoor, tableId: Id<'table'>): TableAccess {
  const page = openPage(reader, who, door);
  const place = reader.livePlace({ level: 'table', id: tableId });
  const source = combined(page?.sources.filter((one) => one.tableId === tableId) ?? []);
  // The limit of the actor counts on the table too: "view as" must not show what the admin behind it may not manage.
  if (!page || !source || place?.baseId !== page.baseId || who.limit('record.read', place)) return closedTable(tableId);

  // Nobody has published a draft, so nobody has decided to open more than the person has anyway, for reading and for writing.
  const base = page.draft ? throughBase(reader, who, tableId) : null;
  if (base && !base.permissions.has('record.read')) return closedTable(tableId);
  const { rights } = page;
  const may = (permission: ScopedPermission): boolean => rights.has(permission) && (!base || base.permissions.has(permission)) && (permission === 'record.read' || !who.link || !page.isExtension);
  const sight = rulesOnPage(reader, who, rights, tableId);
  const creates = source.create && may('record.create');
  const editsCells = may('record.update') || creates;
  const fields = new Map<Id<'field'>, FieldAccess>();
  const doorFields = new Set<Id<'field'>>();
  const linkChoices = new Map<Id<'field'>, FilterGroup | null>();
  for (const field of reader.liveFields(tableId)) {
    const { id } = field;
    const onPage = source.fields.get(id);
    // Nobody clicks where strangers look, and what a button opens isn't for them (decision 031).
    if (!onPage || (who.link && field.type === 'button')) continue;
    // Which records a filter offers says something about the fields it reads. In a draft nobody has decided to tell that yet.
    if (field.type === 'link' && onPage.choices !== undefined) linkChoices.set(id, page.draft && !readsAll(reader, who, field, onPage.choices) ? null : onPage.choices);
    const allowed = lessOpen(fieldAccessIn(sight, id), base ? base.fields.get(id) ?? 'hidden' : 'editable');
    const isOpen = onPage.editable && editsCells && openOnOtherSide(reader, who, rights, field) && (!who.link || isForStrangers(reader, who, rights, field));
    if (onPage.shown) fields.set(id, lessOpen(isOpen ? 'editable' : 'readOnly', allowed));
    else {
      fields.set(id, 'hidden');
      // Publishing decides that a page may sort and group by a field its readers can't see. For strangers a rule for everyone still counts.
      if (allowed !== 'hidden' || (!page.draft && !who.link)) doorFields.add(id);
    }
  }
  const permissions = new Set<Permission>();
  const allow = (permission: 'record.read' | 'record.create' | 'record.update' | 'record.delete' | 'comment.create' | 'export', onPage: boolean): void => {
    if (onPage && may(permission)) permissions.add(permission);
  };
  allow('record.read', source.read);
  allow('record.create', source.create);
  allow('record.update', source.read && [...fields.values()].includes('editable'));
  allow('record.delete', source.delete);
  allow('comment.create', source.comment);
  allow('export', source.read);
  const records = base ? openInBoth(recordFilters(sight), base.recordFilters) : recordFilters(sight);
  // Sorting by a field that a rule hides from this person would tell them something about its values.
  const doorSort = source.sort.filter(({ fieldId }) => doorFields.has(fieldId) || (fields.get(fieldId) ?? 'hidden') !== 'hidden');
  const sees = (id: Id<'field'>): boolean => (fields.get(id) ?? 'hidden') !== 'hidden';
  // A published page decides by all its fields. In a draft and for strangers only by those that the page may work with for them.
  const works = (id: Id<'field'>): boolean => (page.draft || who.link ? sees(id) || doorFields.has(id) : fields.has(id));
  // A button writes what the page says, but nothing that a rule or the role closes for this person.
  const mayWrite = (id: Id<'field'>): boolean => may('record.update') && fields.has(id) && fieldAccessIn(sight, id) === 'editable';
  const [given, closed] = [source.acts.filter((act) => (act.deletes ? may('record.delete') : act.writes.every(mayWrite))), new Set<Id<'field'>>()];
  // Whoever doesn't get a button doesn't learn either that some records would have it. In a draft all of them are there to look at.
  if (!page.draft) for (const act of source.acts) if (!given.includes(act)) closed.add(act.place);
  const doorShowing = source.showing.filter(({ fieldId }) => !closed.has(fieldId)).filter(({ fieldId }) => sees(fieldId) || buttonInField(fieldId) !== null).flatMap(({ fieldId, filter }) => {
    const named = [...fieldsInFilter(filter)];
    if (who.link) return buttonInField(fieldId) !== null ? [] : [{ fieldId, filter: named.every(works) ? filter : null }];
    // Whether a button is there is always decided here, because clicking it asks the same.
    if (buttonInField(fieldId) !== null) return named.every(works) ? [{ fieldId, filter }] : [{ fieldId, filter: null }];
    return named.every(sees) || !named.every(works) ? [] : [{ fieldId, filter }];
  });
  const writes = new Set(given.flatMap((act) => act.writes));
  const doorActs = page.draft || who.link ? null : { writes, deletes: given.some((act) => act.deletes) };
  const doorButtons = page.draft || who.link ? [] : source.buttons;
  return {
    tableId, permissions, fields, doorFields, recordFilters: source.read ? records : [], doorFilter: source.filter, doorSort, linkChoices,
    ...(doorButtons.length > 0 ? { doorButtons } : {}), ...(doorActs && (writes.size > 0 || doorActs.deletes) ? { doorActs } : {}),
    ...(doorShowing.length > 0 ? { doorShowing, ...(who.link ? { withholds: true as const } : {}) } : {}), ...(source.comment && !who.link ? {} : { withoutComments: true }),
  };
}
function readsAll(reader: Reader, who: Who, { options }: AccessField, filter: FilterGroup | null): boolean {
  const { fields } = throughBase(reader, who, (options as Extract<Field, { type: 'link' }>['options']).tableId);
  return filter !== null && [...fieldsInFilter(filter)].every((id) => (fields.get(id) ?? 'hidden') !== 'hidden');
}
