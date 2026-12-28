import { readFileSync } from 'node:fs';
import type { Accounts } from '../accounts/index.ts';
import { reportsToIn } from '@sharetable/shared';
import { restorePause } from '../data/backups/installation.ts';
import { textAt } from '../moving/airtable/loose.ts';
import { News } from '../updates/news.ts';
import { projectIn } from '../updates/project.ts';
import { GITHUB, Updates } from '../updates/updates.ts';
import type { UpdateAddresses } from '../updates/updates.ts';
import type { DataFolder } from './dataFolder.ts';
import { CHANGELOG, CHANGES, IS_BUILT, MANIFEST } from './program.ts';

/** Everything that says which version this is. For tests, each can be another one. `isBuilt`: false for a server that runs from the source. */
export interface UpdateSource { changelog?: string; translations?: string; isBuilt?: boolean; manifest?: { version: string; repository?: unknown; bugs?: unknown }; addresses?: UpdateAddresses }
interface Context { accounts: Accounts; db: DataFolder['db']; clock: () => number; isOn: () => boolean; onError(error: unknown): void }

/** Beside the settings, and none of them: nobody chooses it. */
const KEPT_AS = 'knownReleases';

export function updateParts({ accounts, db, clock, isOn, onError }: Context, source: UpdateSource = {}): { news: News; updates: Updates; /** Where error reports go. */ reportsTo: string | null } {
  const { changelog = CHANGELOG, translations = CHANGES, isBuilt = IS_BUILT, manifest = JSON.parse(readFileSync(MANIFEST, 'utf8')) as unknown, addresses = GITHUB } = source;
  const { installation } = accounts.data;
  const version = textAt(manifest, 'version') ?? '0.0.0';
  return {
    reportsTo: reportsToIn(manifest),
    news: new News({ file: changelog, translations, installed: isBuilt ? version : null, onError }),
    updates: new Updates({
      project: projectIn(manifest), installed: version, addresses, clock, isOn, isPaused: () => restorePause(db) !== null,
      read: () => installation.settings().get(KEPT_AS), write: (value) => { installation.setSetting(KEPT_AS, value); },
    }),
  };
}
