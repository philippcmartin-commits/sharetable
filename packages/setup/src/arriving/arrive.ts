import { mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { compareVersions } from '../../../shared/src/model/versions.ts';
import { RELEASE_FILE, keysIn, readRelease, sha256Of } from '../../../server/src/updates/signed.ts';
import { needSpace } from '../install.ts';
import { isVersion } from '../place.ts';
import type { Place } from '../place.ts';
import { doesNotRun, whyNotRunning } from '../programFiles.ts';
import { unpack } from './pack.ts';

/** Where the server puts what it has downloaded. Everything in `versions` that isn't in use goes with the next update. */
export const downloadsOf = (place: Place): string => join(place.versions, 'download');
/** As they are called in a release. */
const SYSTEM = `${process.platform}-${process.arch}`;

/**
 * Puts the version that was downloaded beside the one that runs, and nothing else. What the server says about it counts for nothing: the signature is checked
 * with the keys of the version that runs, and what is unpacked is what was checked, and not a file that could be another one by now.
 */
export function bringDownloaded(place: Place, version: string, system = SYSTEM): void {
  const { current } = place;
  if (current === null || !isVersion(version) || compareVersions(version, current) <= 0) throw new Error(`${version} isn't newer than ${current ?? 'what is here'}`);
  const from = downloadsOf(place);
  const keys = keysIn(JSON.parse(readFileSync(join(place.version(current), 'package.json'), 'utf8')));
  const release = readRelease(readFileSync(join(from, RELEASE_FILE), 'utf8'), keys);
  const pack = release.packs.get(system);
  if (release.version !== version || !pack) throw new Error(`The release has no version ${version} for ${system}`);
  const content = readFileSync(join(from, pack.file));
  if (content.length !== pack.size || sha256Of(content) !== pack.sha256) throw new Error('The pack isn\'t the one that was signed');
  needSpace(place);
  const [arriving, folder] = [join(place.versions, `${version}.arriving`), place.version(version)];
  for (const old of [arriving, folder]) rmSync(old, { recursive: true, force: true, maxRetries: 5 });
  mkdirSync(place.versions, { recursive: true });
  unpack(content, arriving);
  const said = (JSON.parse(readFileSync(join(arriving, 'package.json'), 'utf8')) as { version?: unknown }).version;
  // no text
  const reason = said === version ? whyNotRunning(join(arriving, process.platform === 'win32' ? 'node.exe' : 'node'), arriving, version) : `It says that it is ${String(said)}.`;
  if (reason !== null) { rmSync(arriving, { recursive: true, force: true, maxRetries: 5 }); throw doesNotRun(reason); }
  renameSync(arriving, folder);
}
