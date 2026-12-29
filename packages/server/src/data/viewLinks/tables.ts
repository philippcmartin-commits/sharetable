import { AppError, NEVER_BY_LINK, VIEW_LINK, asksForUser, fieldsInFilter, fieldsInShowing, newId, phrase, ruleFilterSchema, sourcesIn, t } from '@toastable/shared';
import type { Actor, BodyOf, FilterGroup, Id, LinkedInterface, PageConfig, PageSource, SharedTable, TableLinkPreview, TableLinksAnswer, ViewConfig } from '@toastable/shared';
import { inTransaction } from '../../db/open.ts';
import { prepared } from '../memory/statements.ts';
import type { PageRequest } from '../pages/building.ts';
import { schemaOf } from '../pages/building.ts';
import { addInterface, addPage } from '../pages/pages.ts';
import { publishWithin } from '../pages/publish.ts';
import { readConfig, storedInterfaces, storedPage, storedPages } from '../pages/stored.ts';
import { digestOf } from '../revision.ts';
import { place as moveTo } from '../structure/order.ts';
import { isReadable } from '../structure/reach.ts';
import { VIEW, seesView, viewFrom } from '../structure/storedViews.ts';
import { versionFor } from './fingerprint.ts';
import { keeper, linkedNow, needKnownRules, needSharable } from './links.ts';
import type { SharablePage } from './links.ts';
import { requestOf } from './open.ts';
import type { LinkContext } from './open.ts';
import { describeTrial } from './preview.ts';
import { addLink, isOver, linkById, linksOf } from './rows.ts';
import { approvableNow } from './writing.ts';

/*
 * Tables by link in one step (decision 034). It makes an ordinary interface with the same functions as somebody who builds it, so it has no rights of its own to
 * check: `addPage`, `publishWithin` and `needSharable` ask for everything that they always ask for.
 */
type Asked = BodyOf<'previewTableLink'>;
interface Place { actor: Actor; baseId: Id<'base'> }
interface Hashes { secretHash: string; passwordHash: string | null }
type Making = Hashes & { expiresAt: string | null };
interface Made { interfaceId: Id<'interface'>; id: Id<'viewLink'>; request: PageRequest; pages: SharablePage[]; version: string }

/** Carries the answer out of the transaction, which is then undone. */
class Planned extends Error {
  readonly plan: TableLinkPreview;
  constructor(plan: TableLinkPreview) { super('Planned'); this.plan = plan; } // no text
}
/** What strangers could read and change, by really making all of it and taking it back. */
export function previewTableLink(context: LinkContext, place: Place, asked: Asked): TableLinkPreview {
  try {
    return inTransaction(context.store.db, () => {
      const { id, request, pages, version } = make(context, place, asked, { secretHash: newId('viewLink'), passwordHash: null, expiresAt: null });
      const link = linkById(context.store.db, id);
      if (!link) throw new Error('The link is not there'); // no text
      throw new Planned({ tables: describeTrial(context, { request, pages, link }).tables.map(inOneStep), version });
    });
  } catch (error) {
    if (error instanceof Planned) return error.plan;
    throw error;
  }
}
/** Each table has a list and a page for one record, which the person hasn't heard of yet. */
const inOneStep = (table: SharedTable): SharedTable => ({ ...table, pages: [] });

export function createTableLink(
  context: LinkContext, place: Place, { version: seen, despiteRules, ...asked }: Omit<BodyOf<'createTableLink'>, 'password'>, hashes: Hashes, made: (id: Id<'viewLink'>, interfaceId: Id<'interface'>) => void,
): Pick<Made, 'id' | 'interfaceId'> {
  return inTransaction(context.store.db, () => {
    const { id, interfaceId, request, pages, version } = make(context, place, asked, { ...hashes, expiresAt: asked.expiresAt });
    if (version !== seen) throw new AppError('conflict', 'One of these tables has changed since you looked at it. Look at it again', { path: ['version'] });
    needKnownRules(request, pages.map(({ config }) => config), despiteRules);
    made(id, interfaceId);
    return { id, interfaceId };
  });
}

function make(context: LinkContext, { actor, baseId }: Place, asked: Asked, { expiresAt, ...hashes }: Making): Made {
  const { store } = context;
  const { db } = store;
  if (!context.isAllowed()) throw new AppError('notAllowed', 'Links to look at an interface are switched off for the whole installation');
  const keeperId = keeper(actor);
  const request = requestOf(context, actor, baseId);
  const sources = sourcesFor(request, asked);
  const interfaceId = addInterface(request, { name: asked.name, description: '' });
  const publish = (name: string, draft: PageConfig): Id<'page'> => {
    const pageId = addPage(request, interfaceId, { name, draft });
    publishWithin(request, { interfaceId, pageId }, { ifRevision: String(storedPage(db, interfaceId, pageId).revision), open: [] });
    return pageId;
  };
  const lists = sources.map(({ name, source, layout }) => {
    const detailPageId = publish(t('Record in {table}', { table: name }), { type: 'record', description: '', source, buttons: [] });
    return { detailPageId, pageId: publish(name, { type: 'list', description: '', source: { ...source, detailPageId }, layout, color: null, search: true, userFilters: [], buttons: [] }) };
  });
  for (const { detailPageId } of lists) moveTo(db, 'pages', interfaceId, detailPageId, null);
  const chosen = lists.flatMap(({ pageId, detailPageId }) => [pageId, detailPageId]).map((pageId) => ({ pageId, extension: false }));
  const { pages } = needSharable(context, { actor, baseId, interfaceId }, chosen, asked.mayChange);
  const id = newId('viewLink');
  addLink(db, {
    id, interfaceId, name: asked.name, expiresAt, isTrial: false, keeperId, createdAt: new Date(store.nowMs).toISOString(),
    pages: linkedNow(request, pages, asked.mayChange), mayChange: asked.mayChange, mayDelete: asked.mayDelete, ...hashes,
  });
  return { id, interfaceId, request, pages, version: versionOf(request, pages, asked) };
}
/** The same for the same tables at the same state, although every page gets another ID each time. */
function versionOf(request: PageRequest, pages: readonly SharablePage[], { tables, mayChange, mayCreate, mayDelete }: Asked): string {
  const now = approvableNow(request.store.db, schemaOf(request));
  const all = pages.map(({ config }) => now(JSON.stringify(config.type === 'list' ? { ...config, source: { ...config.source, detailPageId: null } } : config), mayChange).approval);
  return versionFor(null, digestOf([all, tables, mayChange, mayCreate, mayDelete]));
}

interface NewPage { name: string; source: PageSource; layout: Extract<PageConfig, { type: 'list' }>['layout'] }
type Look = Exclude<ViewConfig, { type: 'form' }>;
function sourcesFor(request: PageRequest, { tables, mayChange, mayCreate, mayDelete }: Asked): NewPage[] {
  const schema = schemaOf(request);
  const views = new Map(tables.map(({ tableId, viewId }, index) => [tableId, viewId === null ? null : lookOf(request, tableId, viewId, index)]));
  const showsNames = (id: Id<'table'>): boolean => tables.some((one) => one.tableId === id && one.fieldIds.some((fieldId) => fieldId === schema.tables.get(id)?.primaryFieldId));
  return tables.map(({ tableId, fieldIds }, index): NewPage => {
    const table = schema.tables.get(tableId);
    const access = request.gate.table(tableId);
    if (!table || !access.permissions.has('record.read')) throw new AppError('invalidValue', phrase('The page uses a table that does not exist, or that you cannot see'), { path: ['tables', index, 'tableId'] });
    const missing = fieldIds.findIndex((id) => schema.fields.get(id)?.tableId !== tableId || !isReadable(request.gate, schema, id));
    if (missing >= 0) throw new AppError('invalidValue', phrase('The page uses a field that does not exist, or that you cannot see'), { path: ['tables', index, 'fieldIds', missing] });
    const view = views.get(tableId) ?? null;
    const filter = view?.filter && view.filter.items.length > 0 ? view.filter : null;
    const isChosen = ({ fieldId }: { fieldId: Id<'field'> }): boolean => fieldIds.includes(fieldId);
    const fields = fieldIds.map((fieldId) => {
      const field = schema.fields.get(fieldId);
      const isOpen = mayChange && field !== undefined && !NEVER_BY_LINK.has(field.type) && access.fields.get(fieldId) === 'editable';
      if (field?.type !== 'link') return { fieldId, editable: isOpen, shown: true, linkChoices: null };
      // Somebody who can choose a record finds out its name, and can look for all of them. So only names that the link shows anyway can be chosen.
      const linkChoices = isOpen && showsNames(field.options.tableId) ? offered(schema.tables.get(field.options.tableId)?.primaryFieldId, views.get(field.options.tableId)?.filter ?? null) : null;
      return { fieldId, editable: linkChoices !== null, shown: true, linkChoices };
    });
    // What the view shows only under a condition, strangers get only under the same one.
    const conditions = new Map(view?.fields.map(({ fieldId, showIf }) => [fieldId, showIf]));
    const named = [...(filter ? fieldsInFilter(filter) : []), ...fieldsInShowing(view?.fields.filter(isChosen) ?? [])];
    const used = [...new Set(named)].filter((id) => !fieldIds.includes(id));
    return {
      name: table.name,
      source: {
        tableId, filter, sort: view?.sort.filter(isChosen) ?? [],
        fields: [...fields.map((one) => { const showIf = conditions.get(one.fieldId); return showIf ? { ...one, showIf } : one; }), ...used.map((fieldId) => ({ fieldId, editable: false, shown: false, linkChoices: null }))],
        allowCreate: mayCreate, allowDelete: mayDelete, allowComments: false, detailPageId: null,
      },
      layout: { as: 'grid', group: view?.type === 'grid' ? view.group.filter(isChosen) : [], rowHeight: view?.type === 'grid' ? view.rowHeight : 'short' },
    };
  });
}
/** A page has to say which records can be chosen. All of them are those with a name and those without one. */
function offered(naming: Id<'field'> | null | undefined, filter: FilterGroup | null): FilterGroup | null {
  if (!naming) return null;
  const parsed = ruleFilterSchema.safeParse(filter?.items.length ? filter : { match: 'any', items: [{ fieldId: naming, operator: 'isEmpty' }, { fieldId: naming, operator: 'isNotEmpty' }] });
  return parsed.success ? parsed.data : null;
}
function lookOf(request: PageRequest, tableId: Id<'table'>, viewId: Id<'view'>, index: number): Look {
  const refuse = (message: Parameters<typeof phrase>[0]): never => { throw new AppError('invalidValue', message, { path: ['tables', index, 'viewId'] }); };
  const row = prepared(request.store.db, `${VIEW} WHERE id = ? AND table_id = ? AND deleted_at IS NULL`).get(viewId, tableId);
  const view = row && viewFrom(row);
  if (!view || !seesView(request, view)) return refuse(phrase('This view does not exist'));
  if (!view.config || view.config.type === 'form') return refuse(phrase('This view cannot be shared like that. A form has links of its own'));
  if (view.config.filter && asksForUser(view.config.filter)) return refuse(phrase('This view shows each person their own records. Somebody without an account has none, so choose another view'));
  return view.config;
}

/** What is shared already, so that nobody makes a second interface for the same. Only those that this person may share. */
export function listTableLinks(context: LinkContext, { actor, baseId }: Place): Omit<TableLinksAnswer, 'isAllowed' | 'mayAllowChanges' | 'reach'> {
  const { db, nowMs } = context.store;
  const request = requestOf(context, actor, baseId);
  const schema = schemaOf(request);
  const interfaces = storedInterfaces(db, baseId).flatMap(({ id, name }): LinkedInterface[] => {
    if (!context.may(actor, 'interface.share', { level: 'interface', id })) return [];
    const links = linksOf(db, id);
    const linked = new Set(links.flatMap(({ pages }) => pages.map(({ pageId }) => pageId)));
    if (linked.size === 0) return [];
    const configs = storedPages(db, id).flatMap((page) => (linked.has(page.id) ? readConfig(page.published) ?? [] : []));
    const tableIds = [...new Set(configs.flatMap((config) => sourcesIn(config).map(({ source }) => source.tableId)))].filter((tableId) => request.gate.table(tableId).permissions.has('record.read'));
    return tableIds.length === 0 ? [] : [{ id, name, tableIds, isOpen: context.isAllowed() && links.some(({ isOn, expiresAt }) => isOn && !isOver(expiresAt, nowMs)) }];
  });
  const ruled = prepared(db, "SELECT DISTINCT r.field_id AS id FROM field_rules r JOIN fields f ON f.id = r.field_id JOIN tables t ON t.id = f.table_id WHERE r.access = 'hidden' AND t.base_id = ?").all(baseId);
  return { interfaces: interfaces.slice(0, VIEW_LINK.perInterface), ruledFields: ruled.map((row) => row['id'] as Id<'field'>).filter((id) => isReadable(request.gate, schema, id)) };
}
