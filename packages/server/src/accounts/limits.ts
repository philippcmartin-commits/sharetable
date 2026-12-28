import { AppError, phrase } from '@sharetable/shared';
import type { Accounts } from './context.ts';
import { DAY, HOUR, MINUTE, SECOND, timeAt } from './context.ts';

type Limits = Pick<Accounts, 'data' | 'clock'>;
/** `free` tries without waiting, then `firstMs`, doubled each time up to `maxMs`. Starts again after `forgetMs` without a failure. */
interface Slowdown { free: number; firstMs: number; maxMs: number; forgetMs: number }
/** Something to slow down: a bucket name with its policy. */
export interface Brake {
  bucket: string; slowdown: Slowdown;
  /** Only one person from one place, so a success clears all failures before it. */ personal?: true;
  /** Doesn't hold back whose free tries in this other bucket are not used up: strangers fill this one, and the person must get in with the right password. */ unlessFreeIn?: Brake;
}
/** A brake after `brake` has counted a try. `heldUntil`: the try was let through although others keep the bucket blocked until then. */
export interface Taken extends Brake { heldUntil: string | null }

export const SLOWDOWNS = {
  /** One address guessing for one account. */ accountAtAddress: { free: 5, firstMs: 5 * SECOND, maxMs: 15 * MINUTE, forgetMs: DAY },
  /** One address guessing for many accounts. Several people can share an address, so more is free. */ address: { free: 20, firstMs: 5 * SECOND, maxMs: 15 * MINUTE, forgetMs: HOUR },
  /** One IPv6 network with its endless addresses. Many people can share it, so the waits stay short. */ network: { free: 200, firstMs: 5 * SECOND, maxMs: MINUTE, forgetMs: HOUR },
  /** Many addresses guessing for one account. Whoever still has free tries at their own address isn't held back by it, so strangers can't keep the real person out. */ account: { free: 20, firstMs: SECOND, maxMs: MINUTE, forgetMs: DAY },
  /** A browser that has signed in before. Counts instead of all above. */ device: { free: 5, firstMs: 5 * SECOND, maxMs: 5 * MINUTE, forgetMs: DAY },
  /** Asking for the password again inside one session. */ confirm: { free: 5, firstMs: 5 * SECOND, maxMs: 15 * MINUTE, forgetMs: DAY },
  /** Only reached with the right password. Six digits are few, so the waits are long. */ code: { free: 5, firstMs: 30 * SECOND, maxMs: HOUR, forgetMs: DAY },
} satisfies Record<string, Slowdown>;

const tooMany = (waitMs: number) => {
  const retryAfter = Math.max(1, Math.ceil(waitMs / SECOND));
  return new AppError('tooManyRequests', phrase('Too many tries. Wait {seconds} seconds.', { seconds: String(retryAfter) }), { retryAfter });
};

/**
 * Counts a try as failed before it is checked. Otherwise a hundred tries at the same moment would all pass.
 * Throws if one of the brakes says wait; then nothing is counted. After a success give the result to `release` or `succeeded`.
 */
export function brake(context: Limits, brakes: readonly Brake[]): Taken[] {
  const now = context.clock();
  const failures = ({ bucket, slowdown }: Brake): number => {
    const row = context.data.limits.read(bucket);
    return row && now.getTime() - Date.parse(row.since) < slowdown.forgetMs ? row.count : 0;
  };
  let longest = 0;
  const taken = brakes.map((one): Taken => {
    const until = context.data.limits.read(one.bucket)?.blockedUntil ?? null;
    const wait = until ? Date.parse(until) - now.getTime() : 0;
    // Longer than any wait we give: the clock of the PC was changed.
    if (wait <= 0 || wait > one.slowdown.maxMs) return { ...one, heldUntil: null };
    const own = one.unlessFreeIn;
    if (!own || failures(own) >= own.slowdown.free) longest = Math.max(longest, wait);
    return { ...one, heldUntil: until };
  });
  if (longest > 0) throw tooMany(longest);
  for (const one of taken) {
    const { bucket, slowdown } = one;
    const count = failures(one) + 1;
    const wait = count < slowdown.free ? 0 : Math.min(slowdown.maxMs, slowdown.firstMs * 2 ** Math.min(count - slowdown.free, 40));
    context.data.limits.write(bucket, { count, since: timeAt(now), blockedUntil: wait > 0 ? timeAt(now, wait) : null });
  }
  return taken;
}

/** For what may happen so often in an hour. A window that lies in the future comes from a clock that was changed. */
export function thisHour({ data, clock }: Limits, bucket: string): { count: number; since: string } {
  const row = data.limits.read(bucket);
  const age = row ? clock().getTime() - Date.parse(row.since) : -1;
  return row && age >= 0 && age < HOUR ? row : { count: 0, since: timeAt(clock()) };
}
export function countThisHour(context: Limits, bucket: string): void {
  const { count, since } = thisHour(context, bucket);
  context.data.limits.write(bucket, { count: count + 1, since, blockedUntil: null });
}

/** Takes back what the last `brake` counted. The failures before it stay: an attacker could otherwise reset the count of an address with an own account. */
export function release(context: Limits, brakes: readonly Taken[]): void {
  for (const { bucket, heldUntil } of brakes) {
    const row = context.data.limits.read(bucket);
    if (row) context.data.limits.write(bucket, { ...row, count: Math.max(0, row.count - 1), blockedUntil: heldUntil });
  }
}

/** After a complete success: like `release`, and the own typing mistakes of the last days are forgotten. */
export function succeeded(context: Limits, brakes: readonly Taken[]): void {
  release(context, brakes.filter((one) => !one.personal));
  for (const { bucket } of brakes.filter((one) => one.personal)) context.data.limits.remove(bucket);
}
