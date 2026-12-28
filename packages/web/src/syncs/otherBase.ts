import { t } from '@sharetable/shared';
import type { BaseDescription, Id, SyncOffer, TableDescription } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { settle } from '../state/homes.ts';

/** A base that isn't the open one. Editors for conditions can work with its fields afterwards. */
export async function readOther(baseId: Id<'base'>): Promise<BaseDescription> {
  const base = await call('readBase', { params: { baseId } });
  settle(base);
  return base;
}
export interface Source { base: BaseDescription; table: TableDescription; offer: SyncOffer }
/** The table that a sync takes from, with what it offers to this person for the base `into`. */
export async function readSource({ baseId, tableId }: { baseId: Id<'base'>; tableId: Id<'table'> }, into: Id<'base'>): Promise<Source> {
  const [base, offer] = await Promise.all([readOther(baseId), call('readSyncOffer', { params: { baseId, tableId }, query: { into } })]);
  const table = base.tables.find(({ id }) => id === tableId);
  if (!table) throw new Error(t('This table is not there any more.'));
  return { base, table, offer };
}
