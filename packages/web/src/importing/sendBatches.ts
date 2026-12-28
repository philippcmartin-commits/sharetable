import { MAX_BATCH, t } from '@sharetable/shared';
import { ApiError, messageOf } from '../api/ApiError.ts';
import type { ImportRow, LeftOutRow } from './columns.ts';

export interface ImportProgress {
  done: number;
  created: number;
  leftOut: number;
  total: number;
}

export interface ImportResult {
  created: number;
  leftOut: LeftOutRow[];
  stopped: boolean;
  total: number;
}

export type SendBatch = (rows: readonly ImportRow[], key: string) => Promise<void>;

interface ImportOptions {
  rows: readonly ImportRow[];
  before?: readonly LeftOutRow[];
  send: SendBatch;
  runKey: string;
  onProgress?: (progress: ImportProgress) => void;
  /** Rows that are in the table now, each of them once. */ onCreated?: (rows: readonly ImportRow[]) => void;
  /** true: try the same rows again. false: stop and leave the rest out. */
  askResume: (error: unknown) => Promise<boolean>;
  shouldStop: () => boolean;
}

type Status = { kind: 'created' } | { kind: 'leftOut'; reason: string } | null;

/**
 * Sends rows in batches of at most MAX_BATCH, one after another. A batch refused for its values is halved
 * until the refused rows are found. Other errors pause, and a retry uses the same idempotency key.
 */
export async function importBatches(options: ImportOptions): Promise<ImportResult> {
  const { rows, send, runKey, askResume, shouldStop } = options;
  const before = options.before ?? [];
  const status = rows.map((): Status => null);
  let created = 0;
  const total = rows.length + before.length;
  const report = (): void => {
    const resolved = status.filter((one) => one !== null).length;
    const refused = status.filter((one) => one?.kind === 'leftOut').length;
    options.onProgress?.({ done: before.length + resolved, created, leftOut: before.length + refused, total });
  };
  report();
  const keyOf = (start: number, end: number): string => `${runKey}:${start}-${end}`;
  const sendRange = async (start: number, end: number): Promise<boolean> => {
    if (start >= end) return true;
    if (shouldStop()) return false;
    const slice = rows.slice(start, end);
    const key = keyOf(start, end);
    for (;;) {
      try {
        await send(slice, key);
        for (let at = start; at < end; at += 1) status[at] = { kind: 'created' };
        created += end - start;
        options.onCreated?.(slice);
        report();
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.code === 'invalidValue') {
          if (end - start === 1) {
            status[start] = { kind: 'leftOut', reason: messageOf(error) };
            report();
            return true;
          }
          const middle = start + Math.floor((end - start) / 2);
          if (!await sendRange(start, middle)) return false;
          return sendRange(middle, end);
        }
        if (shouldStop()) return false;
        const again = await askResume(error);
        if (!again || shouldStop()) return false;
      }
    }
  };
  let stopped = false;
  for (let start = 0; start < rows.length; start += MAX_BATCH) {
    if (!await sendRange(start, Math.min(rows.length, start + MAX_BATCH))) {
      stopped = true;
      break;
    }
  }
  if (stopped) {
    for (let at = 0; at < rows.length; at += 1) {
      if (status[at] === null) status[at] = { kind: 'leftOut', reason: t('The import was stopped before this row was sent.') };
    }
  }
  const leftOut: LeftOutRow[] = [...before];
  rows.forEach((row, at) => {
    const one = status[at];
    if (one?.kind === 'leftOut') leftOut.push({ values: row.values, reason: one.reason });
  });
  report();
  return { created, leftOut, stopped, total };
}
