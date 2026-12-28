import type { Id } from '@sharetable/shared';
import { call } from '../api/call.ts';
import { fieldsOfRow } from './columns.ts';
import type { Target } from './columns.ts';
import type { SendBatch } from './sendBatches.ts';

/** Sends rows to `createRecords` as text, with the same key for a repeated try of the same range. */
export function senderFor(baseId: Id<'base'>, tableId: Id<'table'>, targets: readonly Target[]): SendBatch {
  return async (rows, key) => {
    await call('createRecords', {
      params: { baseId, tableId },
      body: {
        records: rows.map(({ values }) => ({ fields: fieldsOfRow(values, targets) })),
        convertText: true,
      },
      idempotencyKey: key,
    });
  };
}
