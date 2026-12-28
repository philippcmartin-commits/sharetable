import type { Id } from '@sharetable/shared';
import type { Database } from '../../db/open.ts';

/** The confirmed authenticator app and the recovery codes of a user. One that is being set up is kept in its session. */
export function secondFactorTables(db: Database) {
  const turnOn = db.prepare('UPDATE users SET totp_secret_encrypted = ?, totp_last_step = ? WHERE id = ?');
  const turnOff = db.prepare('UPDATE users SET totp_secret_encrypted = NULL, totp_last_step = NULL WHERE id = ?');
  const useStep = db.prepare('UPDATE users SET totp_last_step = ? WHERE id = ? AND totp_secret_encrypted IS NOT NULL AND (totp_last_step IS NULL OR totp_last_step < ? OR totp_last_step > ?)');
  const addCode = db.prepare('INSERT INTO recovery_codes (user_id, code_hash) VALUES (?, ?)');
  const useCode = db.prepare('UPDATE recovery_codes SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL');
  const removeCodes = db.prepare('DELETE FROM recovery_codes WHERE user_id = ?');
  const codesLeft = db.prepare('SELECT count(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL');
  return {
    turnOn(userId: Id<'user'>, secretEncrypted: string, usedStep: number, codeHashes: readonly string[]): void {
      turnOn.run(secretEncrypted, usedStep, userId);
      removeCodes.run(userId);
      for (const hash of codeHashes) addCode.run(userId, hash);
    },
    turnOff(userId: Id<'user'>): void { turnOff.run(userId); removeCodes.run(userId); },
    /**
     * False if this step or a later one was used before. A stored step after `latest`, the last one possible now, comes from
     * a time when the clock of the PC was ahead. It would block every code until then, so it doesn't count.
     */
    useStep: (userId: Id<'user'>, step: number, latest: number): boolean => Number(useStep.run(step, userId, step, latest).changes) === 1,
    /** False if the code does not exist or was used before. */
    useRecoveryCode: (userId: Id<'user'>, hash: string, at: string): boolean => Number(useCode.run(at, userId, hash).changes) === 1,
    recoveryCodesLeft: (userId: Id<'user'>): number => Number(codesLeft.get(userId)?.['n'] ?? 0),
  };
}
