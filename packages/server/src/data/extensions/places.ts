import { AppError, extensionUseSchema, fieldsInFilter, newId, t } from '@sharetable/shared';
import type { BodyOf, ExtensionCode, ExtensionPlaceSummary, ExtensionPlaceView, ExtensionUse, FilterGroup, Id, PageConfig, RestoreAnswer, TableAccess, TrashItem } from '@sharetable/shared';
import { inTransaction } from '../../db/open.ts';
import type { Database } from '../../db/open.ts';
import { saidNow } from '../../language/said.ts';
import { prepared } from '../memory/statements.ts';
import type { BaseSchema } from '../memory/schema.ts';
import { lookOfAll, lookThrough, schemaOf } from '../pages/building.ts';
import type { PageRequest } from '../pages/building.ts';
import { cutExtension, cutForBuilder } from '../pages/cut.ts';
import { hintsOf, problemsOf } from '../pages/problems.ts';
import { mayTell, needOwnReach } from '../pages/rights.ts';
import { readConfig, storedPage } from '../pages/stored.ts';
import { place } from '../structure/order.ts';
import { missing, needRevision, notAllowed, nextPosition } from '../structure/request.ts';
import { NONE_CHOSEN } from './needs.ts';
import { storedVersions, usedCode, usedVersion } from './stored.ts';

type PlaceId = Id<'extensionPlace'>;
type ExtensionPage = Extract<PageConfig, { type: 'extension' }>;
/** A place is checked like a page with the same settings. It hands out nothing: in a base everybody has their own rights. */
const asPage = (use: ExtensionUse): ExtensionPage => ({ type: 'extension', description: '', ...use });
const useOf = ({ extensionId, version, sources, settings }: ExtensionPage): ExtensionUse => ({ extensionId, version, sources, settings });

interface StoredPlace { id: PlaceId; name: string; config: string; revision: number }
const PLACE = 'SELECT id, name, config, revision FROM extension_places WHERE base_id = ? AND deleted_at IS NULL';
const placeFrom = (row: Record<string, unknown>): StoredPlace => ({ id: row['id'] as PlaceId, name: String(row['name']), config: String(row['config']), revision: Number(row['revision']) });
/** In their order. */
export const storedPlaces = (db: Database, baseId: Id<'base'>): StoredPlace[] => prepared(db, `${PLACE} ORDER BY position, id`).all(baseId).map(placeFrom);
function storedPlace(db: Database, baseId: Id<'base'>, id: PlaceId): StoredPlace {
  const row = prepared(db, `${PLACE} AND id = ?`).get(baseId, id);
  if (!row) throw missing();
  return placeFrom(row);
}
/** null: an older program saved it, and it can't be read any more. */
export function useIn({ config }: Pick<StoredPlace, 'config'>): ExtensionUse | null {
  const parsed = extensionUseSchema.safeParse(JSON.parse(config));
  return parsed.success ? parsed.data : null;
}

/** For the list beside the tables. */
export const placesIn = (db: Database, baseId: Id<'base'>): ExtensionPlaceSummary[] => storedPlaces(db, baseId).map(({ id, name, config, revision }) => {
  const use = useIn({ config });
  return { id, name, version: (use && usedVersion(db, baseId, use)?.version) ?? null, revision: String(revision) };
});

const EMPTY: ExtensionUse = { extensionId: null, version: 'newest', sources: [], settings: {} };
export function readPlace(request: PageRequest, id: PlaceId): ExtensionPlaceView {
  const { store: { db }, baseId, gate, may } = request;
  const stored = storedPlace(db, baseId, id);
  const schema = schemaOf(request);
  const use = useIn(stored);
  const page = asPage(use ?? EMPTY);
  const used = usedVersion(db, baseId, page);
  const builds = may('schema.manage', { level: 'base', id: baseId });
  const head = { id, baseId, name: stored.name };
  if (builds) {
    const around = { db, schema, interfaceId: null, look: lookThrough(gate, schema), opens: (tableId: Id<'table'>) => gate.table(tableId).permissions.has('record.read') };
    return {
      ...head, use: useOf(cutForBuilder(page, (fieldId) => mayTell(request, fieldId as Id<'field'>)) as ExtensionPage), building: { revision: String(stored.revision), hints: hintsOf(page, around).map(saidNow) },
      extension: used && page.extensionId ? { name: used.name, version: used.version, newest: storedVersions(db, page.extensionId)[0]?.version ?? used.version } : null,
      problems: use ? problemsOf(page, around).map(saidNow) : [{ path: [], message: t('The settings of this place cannot be read any more') }],
    };
  }
  const access = (tableId: Id<'table'>) => gate.table(tableId);
  // Which table it is that somebody can't open isn't told, as everywhere in a base.
  const open = { ...page, sources: page.sources.filter(({ source }) => access(source.tableId).permissions.has('record.read') && knows(access(source.tableId), source.filter)) };
  const isBroken = open.sources.length < page.sources.length || problemsOf(page, { db, schema, interfaceId: null, look: lookOfAll(schema), opens: () => true }).length > 0;
  const cut = withinPlace(cutExtension(open, { access: (_item, tableId) => access(tableId), isPublished: () => false }), page, schema, access);
  return {
    ...head, use: useOf(cut), extension: used && { name: used.name, version: used.version },
    problems: isBroken ? [{ path: [], message: t('Something this extension needs is missing, or you cannot see it') }] : [],
  };
}
/**
 * On a page the server holds everybody to every condition, also to those they can't see. In a base the app holds the extension to them, so it has to know all of them.
 * A table with a condition that this person can't see is closed to the extension, and so is changing a link field whose choices they can't see.
 */
const knows = ({ fields }: TableAccess, filter: FilterGroup | null): boolean => filter === null || [...fieldsInFilter(filter)].every((id) => (fields.get(id) ?? 'hidden') !== 'hidden');
/** What was chosen for the place, after `cutExtension` has left what the person may do themselves. Behind a page the door has already done this. */
function withinPlace(cut: ExtensionPage, whole: ExtensionPage, schema: BaseSchema, access: (tableId: Id<'table'>) => TableAccess): ExtensionPage {
  return { ...cut, sources: cut.sources.flatMap((one) => {
    const chosen = whole.sources.find(({ key }) => key === one.key)?.source;
    if (!chosen) return [];
    const before = new Map(chosen.fields.map((field) => [field.fieldId, field]));
    const fields = one.source.fields.flatMap((seen) => {
      const [field, own] = [schema.fields.get(seen.fieldId), before.get(seen.fieldId)];
      if (!own) return [];
      const [editable, choices] = [seen.editable && own.editable, own.linkChoices];
      const mayChoose = field?.type === 'link' && choices !== null && knows(access(field.options.tableId), choices);
      return [{ ...seen, shown: own.shown, editable: editable && (choices === null || mayChoose), linkChoices: editable && mayChoose ? choices : null }];
    });
    const { allowCreate, allowDelete, allowComments } = one.source;
    return [{ ...one, source: { ...one.source, fields, allowCreate: allowCreate && chosen.allowCreate, allowDelete: allowDelete && chosen.allowDelete, allowComments: allowComments && chosen.allowComments } }];
  }) };
}
export function placeCode({ store: { db }, baseId }: PageRequest, id: PlaceId): ExtensionCode {
  return codeFor(db, baseId, useIn(storedPlace(db, baseId, id)));
}
/** Through a page. Readers get what the published page shows, and builders also what the draft would show: in both cases a published version. */
export function pageCode({ store: { db }, baseId, may }: PageRequest, { interfaceId, pageId, draft }: { interfaceId: Id<'interface'>; pageId: Id<'page'>; draft: boolean }): ExtensionCode {
  if (draft && !may('interface.edit', { level: 'interface', id: interfaceId })) throw notAllowed();
  const stored = storedPage(db, interfaceId, pageId);
  const page = readConfig(draft ? stored.draft : stored.published);
  if (page?.type !== 'extension') throw missing();
  return codeFor(db, baseId, page);
}
function codeFor(db: Database, baseId: Id<'base'>, use: Pick<ExtensionUse, 'extensionId' | 'version'> | null): ExtensionCode {
  const found = use && usedCode(db, baseId, use);
  if (!found) throw new AppError('notFound', NONE_CHOSEN.message);
  // Its description is for those who build with it.
  return { ...found, manifest: { ...found.manifest, description: '' } };
}

type Building = PageRequest;
const now = ({ store }: Building): string => new Date(store.nowMs).toISOString();
/** At the end of the list. `made` is told the ID inside the transaction. `id`: where it is known beforehand. */
export function createPlace(building: Building, { name, use }: BodyOf<'createExtensionPlace'>, made: (id: PlaceId) => void, id = newId('extensionPlace')): PlaceId {
  const { store: { db }, baseId } = building;
  inTransaction(db, () => {
    needOwnReach(building, { before: null, draft: asPage(use), interfaceId: null });
    prepared(db, 'INSERT INTO extension_places (id, base_id, name, position, config, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, baseId, name, nextPosition(db, 'extensionPlaces', baseId), JSON.stringify(use), now(building));
    made(id);
  });
  return id;
}
/** What is left out stays as it is. `told`: the ID, once it is sure that the place is there. */
export function updatePlace(building: Building, id: PlaceId, { name, use, before, ifRevision }: BodyOf<'updateExtensionPlace'>, told: (id: PlaceId) => void): void {
  const { store: { db }, baseId } = building;
  inTransaction(db, () => {
    const stored = storedPlace(db, baseId, id);
    needRevision(ifRevision, () => String(stored.revision));
    told(id);
    const old = useIn(stored);
    if (use) needOwnReach(building, { before: old && asPage(old), draft: asPage(use), interfaceId: null });
    if (use || name !== undefined) prepared(db, 'UPDATE extension_places SET name = ?, config = ?, revision = revision + 1 WHERE id = ?').run(name ?? stored.name, use ? JSON.stringify(use) : stored.config, id);
    if (before === undefined || before === id) return;
    if (before !== null) storedPlace(db, baseId, before);
    place(db, 'extensionPlaces', baseId, id, before);
  });
}
export function removePlace(building: Building, id: PlaceId, told: (id: PlaceId) => void): void {
  const { store: { db }, baseId } = building;
  inTransaction(db, () => { storedPlace(db, baseId, id); told(id); prepared(db, 'UPDATE extension_places SET deleted_at = ? WHERE id = ?').run(now(building), id); });
}

const TRASHED = 'SELECT id, name, deleted_at FROM extension_places WHERE base_id = ? AND deleted_at IS NOT NULL';
/** For people who may build in the base. */
export const trashedPlaces = (db: Database, baseId: Id<'base'>): TrashItem[] =>
  prepared(db, TRASHED).all(baseId).map((row) => ({ id: String(row['id']), kind: 'extensionPlace', name: String(row['name']), tableId: null, deletedAt: String(row['deleted_at']) }));
export function restoreExtensionPlace(db: Database, baseId: Id<'base'>, id: PlaceId): RestoreAnswer {
  const row = prepared(db, `${TRASHED} AND id = ?`).get(baseId, id);
  if (!row) throw missing();
  inTransaction(db, () => { prepared(db, 'UPDATE extension_places SET deleted_at = NULL WHERE id = ?').run(id); });
  return { name: String(row['name']), emptiedLinks: [], warnings: [] };
}
