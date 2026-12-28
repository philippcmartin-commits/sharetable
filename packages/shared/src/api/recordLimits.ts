/** Limits for reading and writing records. Without schemas, so the browser can load them. */

export const MAX_BATCH = 50;
/**
 * For people without the export permission. One budget per user, for every record in any answer: query, single record,
 * history, comments and the answers to writes. The app needs more than a token, because scrolling loads records.
 * Reaching a limit is written to the audit log. All numbers are settings.
 */
export const READ_LIMITS = {
  pageWithExport: 1000, pageWithoutExport: 100, tokenRecordsPerHour: 5000, sessionRecordsPerHour: 100_000,
} as const;
export const LIST_LIMITS = { /** Places per answer. */ window: 500, /** Of all levels together. */ groups: 2000, summaries: 50 } as const;
