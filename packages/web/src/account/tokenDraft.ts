import { t } from '@sharetable/shared';
import type { BodyInput, ChosenTable, ChosenTableView, Id, TokenRight, TokenView } from '@sharetable/shared';
import type { TokenRights } from './tokenRights.ts';

export type Expiry = 'asIs' | '30' | '90' | '365' | 'never';
/** `all`: every table, also those that are made later. */
export type BaseChoice = 'all' | ReadonlyMap<Id<'table'>, readonly TokenRight[]>;
/** What stands in the form. A base that isn't in `bases` isn't in the token. */
export interface TokenDraft extends TokenRights { name: string; expiry: Expiry; bases: ReadonlyMap<Id<'base'>, BaseChoice> }

export const NEW_TOKEN: TokenDraft = { name: '', expiry: '90', bases: new Map(), canWrite: false, canWriteScripts: false };
export function draftOf({ name, baseIds, tables, canWrite, canWriteScripts }: TokenView): TokenDraft {
  const bases = new Map<Id<'base'>, BaseChoice>(baseIds.map((id) => [id, 'all']));
  for (const { baseId, tableId, rights } of tables) { const before = bases.get(baseId); bases.set(baseId, new Map([...(before instanceof Map ? before : []), [tableId, rights]])); }
  return { name, expiry: 'asIs', bases, canWrite, canWriteScripts };
}

/** null takes the base out. */
export function withBase(draft: TokenDraft, baseId: Id<'base'>, choice: BaseChoice | null): TokenDraft {
  const bases = new Map(draft.bases);
  if (choice === null) bases.delete(baseId); else bases.set(baseId, choice);
  return { ...draft, bases };
}
/** Without a right the table isn't in the token. */
export function withTable(choice: BaseChoice, tableId: Id<'table'>, rights: readonly TokenRight[]): BaseChoice {
  const next = new Map(choice === 'all' ? [] : choice);
  if (rights.length === 0) next.delete(tableId); else next.set(tableId, rights);
  return next;
}
const wholeBases = ({ bases }: TokenDraft): Id<'base'>[] => [...bases].filter(([, choice]) => choice === 'all').map(([id]) => id);
const tablesIn = ({ bases }: TokenDraft): ChosenTable[] => [...bases.values()].flatMap((choice) => (choice === 'all' ? [] : [...choice].map(([tableId, rights]) => ({ tableId, rights: [...rights] }))));
/** The two switches count in bases with all tables. They stand there from the beginning, and go when there are only single tables. */
export const hasSwitches = (draft: TokenDraft): boolean => draft.bases.size === 0 || wholeBases(draft).length > 0;

/** What is missing, in the order of the form. `nameOf`: a base. */
export function problemOf(draft: TokenDraft, nameOf: (id: Id<'base'>) => string): string | null {
  if (!draft.name.trim()) return t('Type a name for the token.');
  if (draft.bases.size === 0) return t('Choose at least one base.');
  const empty = [...draft.bases].find(([, choice]) => choice !== 'all' && choice.size === 0);
  return empty ? t('Choose at least one table of {name}, or take the base out.', { name: nameOf(empty[0]) }) : null;
}

const DAY = 24 * 60 * 60 * 1000;
/** For both routes. Without `expiresAt` a new token never ends, and one that is there keeps its end. */
export function bodyOf(draft: TokenDraft, now: number): Omit<BodyInput<'createToken'>, 'expiresAt'> & { expiresAt?: string } {
  const switches = wholeBases(draft).length > 0;
  return {
    name: draft.name.trim(), baseIds: wholeBases(draft), tables: tablesIn(draft).map(({ tableId, rights }) => ({ tableId, rights: [...rights] })), canWrite: switches && draft.canWrite, canWriteScripts: switches && draft.canWriteScripts,
    ...(draft.expiry === 'asIs' || draft.expiry === 'never' ? {} : { expiresAt: new Date(now + Number(draft.expiry) * DAY).toISOString() }),
  };
}
/** Tables of a base that stand in a token but aren't in the list any more, because the person can't open them. */
export const lostTables = (token: TokenView | null, baseId: Id<'base'>, known: ReadonlySet<string>): ChosenTableView[] => (token?.tables ?? []).filter((one) => one.baseId === baseId && !known.has(one.tableId));
