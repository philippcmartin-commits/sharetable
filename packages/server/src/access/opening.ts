import { AppError, phrase } from '@sharetable/shared';
import type { Actor, CoveredTable, Id, PublishClient, Said } from '@sharetable/shared';
import type { AccessStore } from '../data/access/store.ts';
import type { Bound, Named, Opening, OpeningPlan } from '../data/opening.ts';
import { asValue, quoted } from '../language/said.ts';
import { coveredTables, toldTo } from './covers.ts';
import { decide, rightsAt } from './decide.ts';
import { clientsOf } from './clients.ts';
import type { Client } from './clients.ts';
import { publishedSources } from './page.ts';
import { createReader } from './reader.ts';
import type { Reader } from './reader.ts';
import { rulesOnPage } from './table.ts';
import { whoIs } from './who.ts';
import type { Who } from './who.ts';

type TableId = Id<'table'>;
type Publishing = { interfaceId: Id<'interface'>; pageId: Id<'page'> } | undefined;
interface Opened { client: Client; tableId: TableId }
const keyOf = ({ client, tableId }: Opened): string => `${client.key} ${tableId}`; // no text

/** The one place that compares what people with an interface and nothing else can see before and after a change (decision 032). */
export function createOpening({ store, now }: { store: AccessStore; now: () => Date }): Opening {
  const look = (baseId: Id<'base'>) => { const reader = createReader(store); return { reader, clients: clientsOf(reader, baseId, now().toISOString()) }; };
  /** Everybody with a role on an interface counts here: whoever saw a table whole before, by whatever way, gets nothing new. null: the base isn't there, so what comes back with it was so before. */
  const openNow = (baseId: Id<'base'>): Set<string> | null => {
    const { reader, clients } = look(baseId);
    return reader.livePlace({ level: 'base', id: baseId }) && new Set(clients.flatMap((client) => wholeTables(reader, client).map((tableId) => keyOf({ client, tableId }))));
  };
  const openedSince = (reader: Reader, clients: readonly Client[], before: ReadonlySet<string> | null, publishing: Publishing): Opened[] => clients.filter(({ isOutside }) => isOutside).flatMap((client) => {
    const answers = new Set(publishing?.interfaceId === client.interfaceId ? wholeTables(reader, client, publishing.pageId) : []);
    return wholeTables(reader, client).map((tableId) => ({ client, tableId })).filter((one) => answers.has(one.tableId) || (before !== null && !before.has(keyOf(one))));
  });
  return {
    watch(baseId, named, work, publishing) {
      const before = openNow(baseId);
      const value = work();
      const { reader, clients } = look(baseId);
      needNamed(reader, baseId, openedSince(reader, clients, before, publishing), named);
      return value;
    },
    plan(baseId, actor, work, publishing): OpeningPlan {
      const before = openNow(baseId) ?? new Set();
      work();
      const { reader, clients } = look(baseId);
      const asker = whoIs(reader, actor);
      const opened = openedSince(reader, clients, before, publishing);
      const outside = clients.filter((client) => client.isOutside && client.interfaceId === publishing.interfaceId);
      const names = new Map(outside.map((client) => [client.key, toldAbout(reader, asker, client, publishing.pageId, before)]));
      const shown = outside.filter((client) => !isLikeGroups(client, outside, names)).flatMap((client) => names.get(client.key) ?? []);
      return {
        clients: manages(reader, asker, baseId) ? shown : null, count: shown.length,
        open: [...new Set(opened.map(({ tableId }) => tableId))].map((tableId) => ({ tableId, name: seesTable(reader, asker, tableId) ? store.nameOf({ level: 'table', id: tableId }) : null })),
      };
    },
    boundBy(baseId, ruleIds, actor): Bound {
      const { reader, clients } = look(baseId);
      const bound = clients.filter((client) => client.isOutside && isBound(reader, client, ruleIds));
      const known = manages(reader, whoIs(reader, actor), baseId) ? namesOf(bound) : [];
      return { who: known, others: known.length > 0 ? 0 : bound.length };
    },
  };
}

/** Shown on a published page, as records or by name, and no rule limits which ones. */
const wholeTables = (reader: Reader, { who, interfaceId }: Client, pageId?: Id<'page'>): TableId[] =>
  coveredTables(reader, who, interfaceId, pageId).filter(({ sees }) => sees === 'all').map(({ tableId }) => tableId);
function isBound(reader: Reader, { who, interfaceId }: Client, ruleIds: ReadonlySet<Id<'rule'>>): boolean {
  const rights = rightsAt(reader, who, { level: 'interface', id: interfaceId });
  return rights !== null && [...new Set(publishedSources(reader, interfaceId).map(({ tableId }) => tableId))].some((id) => rulesOnPage(reader, who, rights, id).recordRuleIds.some((one) => ruleIds.has(one)));
}
const manages = (reader: Reader, who: Who, baseId: Id<'base'>): boolean => decide(reader, who, 'access.manage', { level: 'base', id: baseId }).allowed;
const seesTable = (reader: Reader, who: Who, id: TableId): boolean => decide(reader, who, 'record.read', { level: 'table', id }).allowed;
/** Groups say it for their members. */
function namesOf(clients: readonly Client[]): string[] {
  const groups = new Set(clients.flatMap(({ kind, id }) => (kind === 'group' ? [id] : [])));
  return [...new Set(clients.flatMap(({ kind, name, groupIds }) => (name === null || (kind === 'person' && groupIds.some((id) => groups.has(id))) ? [] : [name])))];
}

/** Exactly these tables, so that nobody names all of them without looking. */
function needNamed(reader: Reader, baseId: Id<'base'>, opened: readonly Opened[], named: Named | null): void {
  const ids = [...new Set(opened.map(({ tableId }) => tableId))].sort();
  const open = new Set(named?.open);
  if (ids.length === 0 && open.size > 0) throw new AppError('conflict', 'A table was named as open that nobody would see whole. Look again at who would see what', { path: ['open'] });
  const asker = named && whoIs(reader, named.actor);
  // Also if they know its ID: nobody opens what they can't see.
  const isSeen = !asker || ids.every((id) => seesTable(reader, asker, id));
  if (isSeen && ids.length === open.size && ids.every((id) => open.has(id))) return;
  const names = asker && manages(reader, asker, baseId) ? namesOf(opened.map(({ client }) => client)) : [];
  const who: Said = names.length > 0 ? quoted(names) : phrase('people who have only an interface here', {});
  if (!isSeen) {
    throw new AppError('notAllowed', phrase('This would open records to {who} that you can’t see yourself, so somebody else has to do it', { who: asValue(who) }));
  }
  const tables = quoted(ids.map((id) => reader.store.nameOf({ level: 'table', id })).sort((one, other) => one.localeCompare(other, 'en')));
  throw new AppError('conflict', phrase('No rule would limit {who}: they would see all records of {tables}. Limit them first, or say that this is meant', { who: asValue(who), tables: asValue(tables) }), { path: ['open', ...ids] });
}

function toldAbout(reader: Reader, asker: Who, client: Client, pageId: Id<'page'>, before: ReadonlySet<string>): PublishClient {
  const { key, kind, id, name, members, who, interfaceId } = client;
  // Nobody can make a rule for somebody who has no account yet.
  const hasRule = (tableId: TableId, sees: CoveredTable['sees']): boolean => kind === 'invite' || (sees !== 'all' && reader.rules(tableId).records.some(({ principal }) => principal.type !== 'everyone' && principal.id === id));
  const tables = coveredTables(reader, who, interfaceId, pageId);
  return { kind, id, name, members, tables: toldTo(reader, asker, tables, hasRule), before: tables.flatMap(({ tableId }) => (before.has(`${key} ${tableId}`) ? [tableId] : [])) }; // no text
}
/** Somebody who sees whole only what one of their groups does needs no line of their own. */
function isLikeGroups({ kind, key, groupIds }: Client, all: readonly Client[], told: ReadonlyMap<string, PublishClient>): boolean {
  const groups = all.filter((other) => other.kind === 'group' && groupIds.includes(other.id as Id<'group'>));
  const whole = (one: string): string[] => (told.get(one)?.tables ?? []).filter(({ sees }) => sees === 'all').map(({ tableId }) => tableId);
  const open = new Set(groups.flatMap((group) => whole(group.key)));
  return kind === 'person' && groups.length > 0 && whole(key).every((id) => open.has(id as TableId));
}
