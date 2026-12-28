/** Address, limits and close codes of the live connection. Without schemas, so the browser can load them (the messages are in `live.ts`). */
export const LIVE_PATH = '/api/v1/live';
export const LIVE_LIMITS = {
  /** Per watch. A table counts once for each door, so a full dashboard fits. */ tables: 50, /** Per watch, all tables together. */ records: 5000,
  /** More changed records than this in one table at once: "table" instead of "records". */ changedAtOnce: 200,
  /** Of a message from a client. */ messageBytes: 128 * 1024, connectionsPerPerson: 20,
  /** Per person, all connections together. Enough for 20 tabs that all connect again while one of them scrolls through 5000 records. */ messagesPerMinute: 1200, /** Named in messages, all together. */ recordsPerMinute: 600_000,
} as const;

/** Codes with which the server closes. After `sessionEnded` ask for the session first; after the others connect again, a little later each time. */
export const LIVE_CLOSE = { serverStops: 1001, tooLarge: 1009, serverError: 1011, invalidMessage: 4400, sessionEnded: 4401, tooMany: 4429 } as const;
