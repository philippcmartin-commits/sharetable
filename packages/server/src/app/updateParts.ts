import { readFileSync } from 'node:fs';
import type { Accounts } from '../accounts/index.ts';
import { reportsToIn } from '@toastable/shared';
import { restorePause } from '../data/backups/installation.ts';
import { textAt } from '../moving/airtable/loose.ts';
import { News } from '../updates/news.ts';
import { Installing } from '../updates/installing.ts';
import type { Installer } from '../updates/installing.ts';
import { projectIn } from '../updates/project.ts';
import { keysIn } from '../updates/signed.ts';
import { GITHUB, Updates } from '../updates/updates.ts';
import type { UpdateAddresses } from '../updates/updates.ts';
import type { DataFolder } from './dataFolder.ts';
import { CHANGELOG, CHANGES, IS_BUILT, MANIFEST } from './program.ts';

/** Everything that says which version this is. For tests, each can be another one. `isBuilt`: false for a server that runs from the source. */
export interface UpdateSource {
  changelog?: string; translations?: string; isBuilt?: boolean; manifest?: { version: string; repository?: unknown; bugs?: unknown; updateKeys?: unknown }; addresses?: UpdateAddresses;
  /** Not only for tests: `main.ts` has one if this server was installed. */ installer?: Installer | null; /** What the packs of this system are called. */ system?: string;
}
interface Context { accounts: Accounts; db: DataFolder['db']; clock: () => number; isOn: () => boolean; onError(error: unknown): void }

/** Beside the settings, and none of them: nobody chooses it. */
const KEPT_AS = 'knownReleases';

export function updateParts({ accounts, db, clock, isOn, onError }: Context, source: UpdateSource = {}): { news: News; updates: Updates; /** Where error reports go. */ reportsTo: string | null } {
  const { changelog = CHANGELOG, translations = CHANGES, isBuilt = IS_BUILT, manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as unknown, addresses = GITHUB, installer = null, system } = source;
  const { installation } = accounts.data;
  const version = textAt(manifest, 'version') ?? '0.0.0';
  const [project, keys] = [projectIn(manifest), keysIn(manifest)];
  return {
    reportsTo: reportsToIn(manifest),
    news: new News({ file: changelog, translations, installed: isBuilt ? version : null, onError }),
    updates: new Updates({
      project, installed: version, addresses, clock, isOn, isPaused: () => restorePause(db) !== null,
      read: () => installation.settings().get(KEPT_AS), write: (value) => { installation.setSetting(KEPT_AS, value); },
      installing: project && installer && keys.length > 0 ? new Installing({ project, keys, addresses, installer, ...(system ? { system } : {}) }) : null,
    }),
  };
}
