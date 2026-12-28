import { TOKEN_RIGHTS, needsReading } from '@sharetable/shared';
import type { ChosenTable, Id, TokenRight } from '@sharetable/shared';

export interface StoredChoice extends ChosenTable { baseId: Id<'base'>; tableName: string; baseName: string }
/** The single tables of one token. What is in the trash, by itself or with its base, is left out, so the token does nothing there until it is back. */
export const CHOSEN_TABLES = `SELECT t.table_id, t.rights, b.id AS base_id, x.name AS table_name, b.name AS base_name
  FROM api_token_tables t JOIN tables x ON x.id = t.table_id AND x.deleted_at IS NULL JOIN bases b ON b.id = x.base_id AND b.deleted_at IS NULL
  WHERE t.token_id = ? ORDER BY b.name COLLATE NOCASE, b.id, x.position, x.id`;

export const chosenTables = (rows: readonly Record<string, unknown>[]): StoredChoice[] => rows.map((row) => ({
  tableId: row['table_id'] as Id<'table'>, baseId: row['base_id'] as Id<'base'>, tableName: String(row['table_name']), baseName: String(row['base_name']), rights: rightsIn(String(row['rights'])),
}));
/** What this version doesn't know gives nothing, and neither does a list that makes no sense. */
function rightsIn(text: string): TokenRight[] {
  const stored = JSON.parse(text) as unknown[];
  const known = TOKEN_RIGHTS.filter((right) => stored.includes(right));
  return needsReading(known) ? [] : known;
}
