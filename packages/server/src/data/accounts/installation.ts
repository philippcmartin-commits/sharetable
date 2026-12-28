import type { Database } from '../../db/open.ts';
import { storedNetwork } from './network.ts';
import { restorePause } from '../backups/installation.ts';

/** The one-time code for the first admin, and the settings. */
export function installationTables(db: Database) {
  const setup = db.prepare('SELECT code_hash, used_at FROM setup WHERE id = 1');
  const setCode = db.prepare('INSERT INTO setup (id, code_hash) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET code_hash = excluded.code_hash WHERE used_at IS NULL');
  const useCode = db.prepare('UPDATE setup SET used_at = ? WHERE id = 1 AND code_hash = ? AND used_at IS NULL');
  const settings = db.prepare('SELECT key, value FROM settings');
  const setSetting = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value');
  return {
    /** Through a tunnel that was opened with `open-to-internet`. */
    isOnInternet: (): boolean => { const { door } = storedNetwork(db); return door.kind === 'proxy' && door.internet !== undefined; },
    setup(): { codeHash: string; usedAt: string | null } | null {
      const row = setup.get();
      return row ? { codeHash: String(row['code_hash']), usedAt: row['used_at'] as string | null } : null;
    },
    setSetupCode(hash: string): void { setCode.run(hash); },
    /** False if it was used or replaced before. */
    useSetupCode: (hash: string, at: string): boolean => Number(useCode.run(at, hash).changes) === 1,
    isRestoredCopy: (): boolean => restorePause(db) !== null,
    /** Only what was changed. The defaults are in shared. */
    settings: (): Map<string, unknown> => new Map(settings.all().map((row) => [String(row['key']), JSON.parse(String(row['value'])) as unknown])),
    setSetting(key: string, value: unknown): void { setSetting.run(key, JSON.stringify(value)); },
  };
}
