import { isId, SCOPED_PERMISSIONS, sourcesIn, spoken, t } from '@toastable/shared';
import type { Door, Id, InterfaceSummary, PageConfig, PageDraft, PagePart, PageProblem, PageSummary, PageView } from '@toastable/shared';
import type { Unsaid } from '../../language/said.ts';
import { saidNow } from '../../language/said.ts';
import { buttonState } from '../automations/clicks.ts';
import { storedVersions, usedVersion } from '../extensions/stored.ts';
import { personOf } from '../automations/stored.ts';
import type { Gate } from '../gate.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { fitsWritten } from '../records/defaults.ts';
import { describeContent, opensBase, seenBy } from '../structure/describe.ts';
import { missing } from '../structure/request.ts';
import { addressProblem, shownAddresses } from './addresses.ts';
import { lookOfAll, lookThrough, schemaOf } from './building.ts';
import type { PageRequest } from './building.ts';
import { cutForBuilder, cutForReader } from './cut.ts';
import { measuredFields } from './measured.ts';
import { hintsOf, problemsOf } from './problems.ts';
import { mayTell, publishRefusal } from './rights.ts';
import { publishWarnings } from '../viewLinks/warnings.ts';
import { readConfig, storedInterfaces, storedPage, storedPages, typeIn } from './stored.ts';
import type { StoredInterface, StoredPage } from './stored.ts';

/** Those the person has a role on. Without any, and without the base, it is as if the base weren't there. */
export function listInterfaces(request: PageRequest): InterfaceSummary[] {
  const { store: { db }, baseId, gate, may } = request;
  schemaOf(request);
  const open = storedInterfaces(db, baseId).filter(({ id }) => may('record.read', { level: 'interface', id }));
  if (open.length === 0 && !opensBase({ db }, { gate, may: (permission, scope) => scope !== null && may(permission, scope) }, baseId)) throw missing();
  return open.map((one) => summaryOf(request, one));
}

function summaryOf({ store: { db }, baseId, may, mayGive }: PageRequest, { id, name, description, picture, look, navigation }: StoredInterface): InterfaceSummary {
  const permissions = SCOPED_PERMISSIONS.filter((permission) => may(permission, { level: 'interface', id }));
  const builds = permissions.includes('interface.edit');
  const pages = storedPages(db, id).flatMap((page): PageSummary[] => {
    if (builds) return [{ id: page.id, name: page.name, type: typeIn(page.draft), building: stateOf(page) }];
    return page.published === null ? [] : [{ id: page.id, name: page.name, type: typeIn(page.published) }];
  });
  const canShare = mayGive !== undefined && mayGive({ level: 'base', id: baseId }) && mayGive({ level: 'interface', id });
  return { id, name, description, picture, ...(look ? { look } : {}), ...(navigation ? { navigation } : {}), canShare, baseId, permissions, pages };
}
const stateOf = ({ draft, published }: StoredPage): { isPublished: boolean; hasChanges: boolean } => ({ isPublished: published !== null, hasChanges: draft !== published });

interface PagePlace { interfaceId: Id<'interface'>; pageId: Id<'page'> }
/** What a page shows of tables, once for each place of it. A dashboard has many, so each gate is only built where there is a table. */
function partsThrough(request: PageRequest, page: PageConfig, { id, name }: StoredPage, draft: boolean): { parts: PagePart[]; gates: Map<number | null, Gate> } {
  const schema = schemaOf(request);
  const gates = new Map(sourcesIn(page).map(({ item }) => {
    const door: Door = { via: 'page', pageId: id, draft, ...(item === null ? {} : { item }) };
    return [item, request.gateAt(door)] as const;
  }));
  const parts = sourcesIn(page).flatMap(({ item, source }): PagePart[] => {
    const gate = gates.get(item);
    const table = schema.tables.get(source.tableId);
    const access = gate?.table(source.tableId);
    if (!gate || !table || !access?.permissions.has('record.read')) return [];
    // Someone without the base doesn't learn what the table is called. The page has a name for them.
    const isKnown = request.gate.table(table.id).permissions.size > 0;
    const content = describeContent(gate, table, seenBy(gate, schema), (id) => schema.fields.get(id));
    const measured = measuredFields(page.type === 'dashboard' && item !== null ? page.items[item] ?? null : null, access, lookOfAll(schema));
    return [{ item, table: { ...content, fields: [...content.fields, ...measured], name: isKnown ? table.name : name, description: '', views: [] }, unseen: draft ? [...access.doorFields ?? []] : [] }];
  });
  return { parts, gates };
}

/** What readers get, also if a builder asks. */
export function readPage(request: PageRequest, { interfaceId, pageId }: PagePlace): PageView {
  const { store: { db }, baseId } = request;
  const stored = storedPage(db, interfaceId, pageId);
  const page = readConfig(stored.published);
  if (!page) throw missing();
  const schema = schemaOf(request);
  const { parts, gates } = partsThrough(request, page, stored, false);
  const published = new Set(storedPages(db, interfaceId).flatMap((one) => (one.published === null ? [] : [one.id])));
  const config = cutForReader(page, {
    access: (item, tableId) => (gates.get(item) ?? request.gate).table(tableId), field: (id) => schema.fields.get(id), isPublished: (id) => published.has(id),
    works: (on, { automationId, address, set }) => {
      if (automationId) return buttonState(db, baseId, on.source.tableId, automationId) === 'works';
      if (set) return set.every(({ fieldId, to }) => { const field = schema.fields.get(fieldId); return field !== undefined && fitsWritten(db, field, to); });
      return address !== undefined && addressProblem(on, address.formula, (id) => schema.fields.get(id)) === null;
    },
  });
  const shown = parts.filter(({ item }) => config.type !== 'dashboard' || item === null || config.items[item]?.kind !== 'text');
  return {
    ...headOf(stored, request, schema), ...extensionOf(request, page, false), config, parts: shown,
    problems: problemsForReaders(page, config, problemsOf(page, { db, schema, interfaceId, look: lookOfAll(schema), opens: () => true })),
  };
}
/** Which version it is at this moment. Somebody who builds also learns whether there is a newer one. */
function extensionOf({ store: { db }, baseId }: PageRequest, page: PageConfig, builds: boolean): Pick<PageView, 'extension'> {
  if (page.type !== 'extension') return {};
  const used = usedVersion(db, baseId, page);
  const newest = builds && page.extensionId ? storedVersions(db, page.extensionId)[0]?.version : undefined;
  return { extension: used && { name: used.name, version: used.version, ...(newest === undefined ? {} : { newest }) } };
}
/** One sentence, and on a dashboard one for each place that is empty. Buttons and links to pages that are gone are simply not there. */
function problemsForReaders(page: PageConfig, shown: PageConfig, found: readonly Unsaid<PageProblem>[]): PageProblem[] {
  if (page.type === 'dashboard' && shown.type === 'dashboard') {
    const empty = page.items.flatMap((item, index) => (item.kind !== 'text' && shown.items[index]?.kind === 'text' ? [index] : []));
    const broken = found.flatMap(({ path }) => (path.includes('detailPageId') || typeof path[1] !== 'number' ? [] : [path[1]]));
    return [...new Set([...empty, ...broken])].sort((a, b) => a - b).map((index) => ({ path: ['items', index], message: t('Something is missing here. Whoever made this page can repair it') }));
  }
  const matters = found.some(({ path }) => !['buttons', 'pageIds'].includes(String(path[0])) && !path.includes('detailPageId'));
  return matters ? [{ path: [], message: t('Something this page needs is missing. Whoever made it can repair it') }] : [];
}

/** For builders. Fields and records only as far as they have them through the base, too. */
export function readPageDraft(request: PageRequest, { interfaceId, pageId }: PagePlace): PageDraft {
  const { store: { db }, gate } = request;
  const stored = storedPage(db, interfaceId, pageId);
  const schema = schemaOf(request);
  const page = readConfig(stored.draft);
  const cut = (config: PageConfig): PageConfig => shownAddresses(cutForBuilder(config, (id) => isId('field', id) && mayTell(request, id)), lookThrough(gate, schema).seen);
  const published = readConfig(stored.published);
  const about = {
    ...headOf(stored, request, schema), revision: String(stored.revision), ...stateOf(stored), publishedAt: stored.publishedAt,
    published: published && cut(published), publishedBy: stored.publishedBy && gate.mayName(stored.publishedBy, request.baseId) ? personOf(db, stored.publishedBy) : null,
  };
  // Saving anything over it makes it whole again.
  if (!page) return {
    ...about, config: { type: 'overview', description: '', text: '', pageIds: [] }, parts: [], publishRefusal: null, linkWarnings: [], hints: [], problems: [{ path: [], message: t('The settings of this page cannot be read any more') }],
  };
  const around = { db, schema, interfaceId, look: lookThrough(gate, schema), opens: (id: Id<'table'>) => gate.table(id).permissions.has('record.read') };
  const refused = publishRefusal(request, page);
  return {
    ...about, ...extensionOf(request, page, true), hints: hintsOf(page, around).map(saidNow), publishRefusal: refused && spoken(refused.message),
    linkWarnings: publishWarnings(request.store, request, schema, pageId, stored.draft), config: cut(page), parts: partsThrough(request, page, stored, true).parts,
    problems: problemsOf(page, around).map(saidNow),
  };
}
const headOf = ({ id, interfaceId, name }: StoredPage, { baseId }: PageRequest, schema: BaseSchema): Pick<PageView, 'id' | 'interfaceId' | 'baseId' | 'name' | 'timeZone'> => ({ id, interfaceId, baseId, name, timeZone: schema.timeZone });
