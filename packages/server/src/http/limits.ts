import { addressKey } from '../accounts/index.ts';

/**
 * Requests per minute. Sign-in has its own, stricter limit that survives restarts (accounts).
 * `network`: the /64 of an IPv6 address. One person can have all of it, but so can a whole office, so it gets more.
 */
export const REQUESTS_PER_MINUTE = {
  /** Everything, also with wrong cookies or tokens. */ all: { address: 6000, network: 30_000 },
  /** Requests of strangers. */ public: { address: 60, network: 600 },
  /** Looking at pages by link: a page with pictures asks once for each. */ often: { address: 600, network: 3000 },
  token: 600, session: 3000,
} as const;
const WINDOW_MS = 60_000;

export interface Limit { key: string; perMinute: number }
export function limitsFor(kind: 'all' | 'public' | 'often', address: string): Limit[] {
  const { own, network } = addressKey(address);
  const limits = REQUESTS_PER_MINUTE[kind];
  return [{ key: `${kind} ${own}`, perMinute: limits.address }, ...(network ? [{ key: `${kind} ${network}`, perMinute: limits.network }] : [])];
}

/** Counts requests in memory. Kept small: windows that are over are dropped. */
export class RequestCounter {
  readonly #windows = new Map<string, { start: number; count: number }>();
  #cleanedAt = -Infinity;
  /** Seconds to wait, or null if the request may go on. It counts for all limits or, if one is reached, for none. */
  take(limits: readonly Limit[], now: number): number | null {
    this.#clean(now);
    const open = limits.map(({ key, perMinute }) => {
      const window = this.#windows.get(key);
      return { key, perMinute, window: window && this.#runs(window.start, now) ? window : { start: now, count: 0 } };
    });
    const waits = open.filter(({ window, perMinute }) => window.count >= perMinute).map(({ window }) => Math.max(1, Math.ceil((window.start + WINDOW_MS - now) / 1000)));
    if (waits.length > 0) return Math.max(...waits);
    for (const { key, window } of open) { window.count += 1; this.#windows.set(key, window); }
    return null;
  }
  /** A start in the future means the clock of the PC was changed. */
  #runs(start: number, now: number): boolean { return now >= start && now - start < WINDOW_MS; }
  /** At most once per window. With each new address it would take longer the more there are. */
  #clean(now: number): void {
    if (this.#runs(this.#cleanedAt, now)) return;
    this.#cleanedAt = now;
    for (const [key, { start }] of this.#windows) if (!this.#runs(start, now)) this.#windows.delete(key);
  }
}
