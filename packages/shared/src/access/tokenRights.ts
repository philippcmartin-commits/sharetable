import type { Id } from '../model/ids.ts';
import type { Permission } from './permissions.ts';

/**
 * What a token may do in a table that was chosen for it (decision 026). They only cut the rights of its owner and never add to them.
 * The names are stored, so never rename one without a migration.
 */
export const TOKEN_RIGHTS = ['read', 'create', 'change', 'delete', 'comments', 'files', 'structure'] as const;
export type TokenRight = (typeof TOKEN_RIGHTS)[number];
/** Reading comments, and opening files, is part of `record.read` for people. `access/table.ts` closes both without the right for it. */
export const TOKEN_RIGHT_PERMISSIONS: Readonly<Record<TokenRight, readonly Permission[]>> = {
  read: ['record.read', 'export'], create: ['record.create'], change: ['record.update'], delete: ['record.delete'], comments: ['comment.create'], files: [],
  structure: ['schema.manage', 'view.manage', 'view.personal'],
};

export interface ChosenTable { tableId: Id<'table'>; rights: readonly TokenRight[] }
/** Adding is the only thing that makes sense without reading. */
export const needsReading = (rights: readonly TokenRight[]): boolean => !rights.includes('read') && rights.some((right) => right !== 'create');

/** Without anything in it, a token does nothing: a list that got lost never opens more. */
export interface TokenReach {
  /** Bases with all their tables, also those that are made later. */ baseIds: readonly Id<'base'>[];
  /** Counts in `baseIds` only. */ canWrite: boolean; /** The same, for scripts in automations. */ canWriteScripts?: boolean;
  /** Single tables. Their bases are not in `baseIds`. */ tables?: readonly ChosenTable[];
}
const changesSomething = ({ rights }: ChosenTable): boolean => rights.some((right) => TOKEN_RIGHT_PERMISSIONS[right].some((permission) => permission !== 'record.read' && permission !== 'export'));
/** Whether it can change anything anywhere. Where, the access service says. */
export const tokenWrites = ({ canWrite, tables = [] }: Pick<TokenReach, 'canWrite' | 'tables'>): boolean => canWrite || tables.some(changesSomething);
