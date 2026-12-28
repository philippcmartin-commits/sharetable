import { AppError } from '@sharetable/shared';
import type { ApiErrorCode, AuditRow, Id } from '@sharetable/shared';
import type { AuditFilter } from '../data/accounts/audit.ts';
import { addressKey } from './addresses.ts';
import { HOUR, timeAt } from './context.ts';
import type { Accounts, Caller } from './context.ts';
import { requirePermission } from './permissions.ts';
import { SECRET_PATTERN } from './secrets.ts';

type Log = Pick<Accounts, 'data' | 'clock'>;
type AuditDetails = Record<string, unknown>;
/** `userId` null: nobody was signed in. `targetId`: the user, group, base or token it was about. */
interface AuditEntry { userId: Id<'user'> | null; action: string; targetId?: string | null; address?: string | null; details?: AuditDetails }

export const AUDIT_PAGE = 100;
const SECRET_NAME = /passw|secret|csrf|cookie|^(code|token|recoveryCodes?)$/i;
const RECOVERY_CODE = /\b(?:[A-Z2-7]{6}-){3}[A-Z2-7]{6}\b/g;

/** Entries about failed tries, per person and hour, or per address for strangers. Nobody can delete entries, so nobody may fill the disk with them. */
const FAILED_PER_HOUR = 60;

/**
 * Adds an entry. What was done always gets one; of too many failures only the first and then one that says there were more. Call it inside the transaction of the change, so there is no change without its entry.
 * A safety net takes out our own secrets and everything under a name like "password". Don't rely on it: leave secrets out.
 */
export function writeAudit(context: Log, entry: AuditEntry): void {
  const failures = entry.details?.['result'] === 'failed' ? countFailure(context, entry) : 0;
  if (failures > FAILED_PER_HOUR + 1) return;
  if (failures === FAILED_PER_HOUR + 1) { add(context, { ...entry, action: 'moreFailures', targetId: null, details: { result: 'failed', writtenPerHour: FAILED_PER_HOUR } }); return; }
  add(context, entry);
}
function add(context: Log, entry: AuditEntry): void {
  context.data.audit.add({
    at: context.clock().toISOString(), userId: entry.userId, action: entry.action, targetId: withoutSecrets(entry.targetId ?? null) as string | null, address: entry.address ?? null,
    details: withoutSecrets(entry.details ?? {}) as AuditDetails,
  });
}
/** Which failure of this hour it is. Kept in the database, so a restart changes nothing. */
function countFailure(context: Log, { userId, address }: AuditEntry): number {
  const now = context.clock();
  const place = address ? addressKey(address) : null;
  const bucket = `failures:${userId ?? place?.network ?? place?.own ?? ''}`;
  const row = context.data.limits.read(bucket);
  const age = row ? now.getTime() - Date.parse(row.since) : -1;
  // A start in the future means the clock of the PC was changed.
  const window = row && age >= 0 && age < HOUR ? row : { count: 0, since: timeAt(now), blockedUntil: null };
  const count = window.count + 1;
  if (count <= FAILED_PER_HOUR + 1) context.data.limits.write(bucket, { ...window, count });
  return count;
}

/**
 * Runs `work` in one transaction together with its audit entry. If it fails, everything is rolled back and the failure is written.
 * `note` adds details; `about` sets the target when it is only known later.
 */
export function recorded<T>(context: Log, entry: Omit<AuditEntry, 'details'>, work: (note: (details: AuditDetails) => void, about: (targetId: string, userId?: Id<'user'>) => void) => T): T {
  const found: AuditEntry & { details: AuditDetails } = { ...entry, details: {} };
  const note = (details: AuditDetails) => { Object.assign(found.details, details); };
  const about = (targetId: string, userId?: Id<'user'>) => { found.targetId = targetId; if (userId) found.userId = userId; };
  try {
    return context.data.transaction(() => {
      const result = work(note, about);
      writeAudit(context, { ...found, details: { result: 'done', ...found.details } });
      return result;
    });
  } catch (error) {
    // Who it would have become is not true after the rollback, so only what the caller said.
    writeAudit(context, { ...entry, details: { result: 'failed', error: errorCode(error) } });
    throw error;
  }
}
const errorCode = (error: unknown): ApiErrorCode => (error instanceof AppError ? error.code : 'serverError');

/** Newest first. `before` is the `next` of the page before. */
export function readAudit(context: Accounts, caller: Caller, filter: AuditFilter = {}): { entries: AuditRow[]; next: number | null } {
  requirePermission(context, caller, 'users.manage');
  const rows = context.data.audit.read(filter, AUDIT_PAGE + 1);
  const entries = rows.slice(0, AUDIT_PAGE);
  return { entries, next: rows.length > AUDIT_PAGE ? entries.at(-1)?.seq ?? null : null };
}

function withoutSecrets(value: unknown): unknown {
  if (typeof value === 'string') return value.replace(SECRET_PATTERN, '[removed]').replace(RECOVERY_CODE, '[removed]');
  if (Array.isArray(value)) return value.map(withoutSecrets);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, SECRET_NAME.test(name) ? '[removed]' : withoutSecrets(inner)]));
}
