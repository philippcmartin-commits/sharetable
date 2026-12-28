import { viewConfigSchema } from '@sharetable/shared';
import type { Id, ViewConfig } from '@sharetable/shared';
import type { Row } from '../memory/statements.ts';
import type { Builder } from './request.ts';

/** config null: it can't be read any more. */
export interface StoredView { id: Id<'view'>; tableId: Id<'table'>; name: string; config: ViewConfig | null; ownerId: Id<'user'> | null; locked: boolean }

export const VIEW = 'SELECT id, table_id, name, config, owner_id, locked, deleted_at FROM views';
export function viewFrom(row: Row): StoredView {
  const config = viewConfigSchema.safeParse(JSON.parse(String(row['config'])));
  return { id: row['id'] as Id<'view'>, tableId: row['table_id'] as Id<'table'>, name: String(row['name']), config: config.success ? config.data : null, ownerId: row['owner_id'] as Id<'user'> | null, locked: row['locked'] === 1 };
}
/** Personal views belong to one person. Nobody else learns that they exist. */
export const seesView = (builder: Pick<Builder, 'gate'>, view: StoredView): boolean => view.ownerId === null || view.ownerId === builder.gate.userId;
