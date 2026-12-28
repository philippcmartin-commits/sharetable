import { LIVE_LIMITS } from '@sharetable/shared';

/** Everything a test may want to be smaller or faster. */
export interface LiveOptions {
  /** Changes within this time go out together. */ delayMs: number;
  /** How often each connection is checked: session, rights, still there. */ checkEveryMs: number;
  connections: number; connectionsPerPerson: number; /** Per person. */ messagesPerMinute: number; /** Per person. */ recordsPerMinute: number; changedAtOnce: number;
  /** Records that may look different although they were not saved. Working that out takes long, so above it the client fetches. */ comparedAtOnce: number;
  /** Length of one "records" message. Above it the client fetches the page itself. */ messageLength: number;
  /** With more than this still unsent, a connection has to wait for its next message. */ unsentBytes: number;
  /** Whoever has to wait longer than this is disconnected. */ stalledMs: number;
  /** For saying goodbye when the server stops. */ closeMs: number;
}
export const LIVE_OPTIONS: LiveOptions = {
  delayMs: 50, checkEveryMs: 30_000, connections: 500, connectionsPerPerson: LIVE_LIMITS.connectionsPerPerson, messagesPerMinute: LIVE_LIMITS.messagesPerMinute, recordsPerMinute: LIVE_LIMITS.recordsPerMinute,
  changedAtOnce: LIVE_LIMITS.changedAtOnce, comparedAtOnce: 1000, messageLength: 2_000_000, unsentBytes: 512 * 1024, stalledMs: 10_000, closeMs: 1000,
};
