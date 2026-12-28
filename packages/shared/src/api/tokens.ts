import { z } from 'zod';
import { TOKEN_RIGHTS, needsReading } from '../access/tokenRights.ts';
import type { ChosenTable } from '../access/tokenRights.ts';
import type { Id } from '../model/ids.ts';
import { idSchema } from '../model/ids.ts';
import { nameSchema } from '../model/names.ts';
import { phrase } from '../language/speech.ts';

const TOKEN_MOST_TABLES = 500;
const chosen = z.strictObject({ tableId: idSchema('table'), rights: z.array(z.enum(TOKEN_RIGHTS)).min(1).max(TOKEN_RIGHTS.length) })
  .refine(({ rights }) => !needsReading(rights), phrase('Without reading, a token can only add records'));
const parts = {
  name: nameSchema(80),
  /** With all their tables, also those that are made later. */ baseIds: z.array(idSchema('base')).max(100),
  /** Single tables of other bases. */ tables: z.array(chosen).max(TOKEN_MOST_TABLES).refine((tables) => new Set(tables.map(({ tableId }) => tableId)).size === tables.length, phrase('A table is in the list twice')),
  /** In `baseIds`. */ canWrite: z.boolean(),
  /** Scripts reach the secrets of the base and other servers, so a token only writes them when somebody wanted exactly that. */ canWriteScripts: z.boolean(),
};
export const createTokenSchema = z.strictObject({ ...parts, baseIds: parts.baseIds.default([]), tables: parts.tables.default([]), canWriteScripts: parts.canWriteScripts.default(false), expiresAt: z.iso.datetime().optional() })
  .refine(({ baseIds, tables }) => baseIds.length + tables.length > 0, phrase('Choose at least one base or table'))
  .refine(({ canWrite, canWriteScripts }) => canWrite || !canWriteScripts, phrase('A token that writes scripts has to be one that writes'));
/** What is left out stays as it is. A list is replaced as a whole. */
export const updateTokenSchema = z.strictObject({ ...parts, /** null: never. */ expiresAt: z.iso.datetime().nullable() }).partial();

/** With names for whoever reads the list. null: they can't open it (any more). */
export interface ChosenTableView extends ChosenTable { baseId: Id<'base'>; baseName: string | null; tableName: string | null }
