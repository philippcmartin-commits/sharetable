import { AppError, phrase, TOKEN_RIGHTS } from '@sharetable/shared';
import type { Actor, ChosenTable, ChosenTableView, Id, Said, TokenReach, TokenRight } from '@sharetable/shared';
import type { StoredChoice } from '../data/accounts/chosenTables.ts';
import type { TokenContent } from '../data/accounts/tokens.ts';
import { missing } from './context.ts';
import type { Accounts, UserActor } from './context.ts';

type Reach = Required<TokenReach>;
type Known = Pick<Accounts, 'data' | 'access'>;
const NOTHING: Reach = { baseIds: [], tables: [], canWrite: false, canWriteScripts: false };
const refuse = (message: Said, path: string): AppError => new AppError('invalidValue', message, { path: [path] });

/** Each base and right once, in one order, and no writing where there is no whole base for it. */
export function tidyReach({ baseIds, tables, canWrite, canWriteScripts }: Reach): Reach {
  if (baseIds.length + tables.length === 0) throw refuse(phrase('Choose at least one base or table.'), 'baseIds');
  if (canWriteScripts && !canWrite) throw refuse(phrase('A token that writes scripts has to be one that writes.'), 'canWriteScripts');
  if (canWriteScripts && baseIds.length === 0) throw refuse(phrase('A token writes scripts only in a base with all its tables.'), 'canWriteScripts');
  return {
    baseIds: [...new Set(baseIds)], tables: tables.map(({ tableId, rights }) => ({ tableId, rights: TOKEN_RIGHTS.filter((right) => rights.includes(right)) })),
    canWrite: canWrite && baseIds.length > 0, canWriteScripts,
  };
}

/** What `next` has beyond `before`. Only this is checked, so that a token can be made smaller by somebody who has lost rights since. */
function added(context: Known, before: Reach, next: Reach): { bases: Id<'base'>[]; tables: Id<'table'>[]; writing: boolean; scripts: boolean } {
  const rightsBefore = (tableId: Id<'table'>): readonly TokenRight[] => {
    const single = before.tables.find((one) => one.tableId === tableId);
    if (single) return single.rights;
    const baseId = context.data.tokens.baseOf(tableId);
    return !baseId || !before.baseIds.includes(baseId) ? [] : before.canWrite ? TOKEN_RIGHTS : ['read', 'files'];
  };
  const isMore = ({ tableId, rights }: ChosenTable): boolean => { const had = rightsBefore(tableId); return rights.some((right) => !had.includes(right)); };
  return {
    bases: next.baseIds.filter((id) => !before.baseIds.includes(id)), tables: next.tables.filter(isMore).map(({ tableId }) => tableId),
    writing: next.canWrite && !before.canWrite, scripts: next.canWriteScripts && !before.canWriteScripts,
  };
}
const endsLater = (before: string | null, next: string | null): boolean => before !== null && (next === null || next > before);
/** Whether this needs the password again. */
export function isWider(context: Known, before: TokenContent, next: TokenContent): boolean {
  const { bases, tables, writing, scripts } = added(context, before, next);
  return bases.length + tables.length > 0 || writing || scripts || endsLater(before.expiresAt, next.expiresAt);
}

/** Whether this person may give a token what `next` has beyond `before`. It may still hold more than they have: that counts for nothing until they have it. */
export function checkReach(context: Known, actor: UserActor, next: Reach, before: Reach = NOTHING): void {
  const { tokens } = context.data;
  const { bases, tables, scripts } = added(context, before, next);
  for (const { tableId } of next.tables) {
    const baseId = tokens.baseOf(tableId);
    if (baseId && next.baseIds.includes(baseId)) throw refuse(phrase('Choose all tables of a base or single ones, not both.'), 'tables');
  }
  for (const baseId of bases) {
    // A base the person can't see answers like one that does not exist.
    if (!tokens.baseExists(baseId) || !mayRead(context, actor, { level: 'base', id: baseId })) throw missing();
    mustMakeTokens(context, actor, baseId);
  }
  for (const tableId of tables) {
    const baseId = tokens.baseOf(tableId);
    if (!baseId || !mayRead(context, actor, { level: 'table', id: tableId })) throw missing();
    mustMakeTokens(context, actor, baseId);
  }
  for (const id of next.canWriteScripts ? (scripts ? next.baseIds : bases) : []) {
    if (!context.access.can(actor, 'script.edit', { level: 'base', id }).allowed) throw new AppError('notAllowed', 'You are not allowed to write scripts in this base, so your token cannot either.');
  }
}
const mayRead = ({ access }: Known, actor: Actor, scope: { level: 'base'; id: Id<'base'> } | { level: 'table'; id: Id<'table'> }): boolean => access.can(actor, 'record.read', scope).allowed;
function mustMakeTokens({ access }: Known, actor: Actor, id: Id<'base'>): void {
  if (!access.can(actor, 'token.create', { level: 'base', id }).allowed) throw new AppError('notAllowed', 'You are not allowed to create tokens for this base.');
}

/** With the names of what this person may open. */
export function shownTables(context: Known, actor: Actor, tables: readonly StoredChoice[]): ChosenTableView[] {
  return tables.map(({ tableId, baseId, tableName, baseName, rights }) => {
    const isOpen = mayRead(context, actor, { level: 'table', id: tableId });
    return { tableId, baseId, rights, tableName: isOpen ? tableName : null, baseName: isOpen || mayRead(context, actor, { level: 'base', id: baseId }) ? baseName : null };
  });
}
/** The same for bases with all tables. */
export const shownBases = (context: Known, actor: Actor, baseIds: readonly Id<'base'>[]): { id: Id<'base'>; name: string | null }[] =>
  baseIds.map((id) => ({ id, name: mayRead(context, actor, { level: 'base', id }) ? context.data.tokens.baseName(id) : null }));
