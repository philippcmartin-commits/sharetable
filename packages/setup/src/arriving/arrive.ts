import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { compareVersions } from '../../../shared/src/model/versions.ts';
import { RELEASE_FILE, keysIn, readRelease, sha256Of } from '../../../server/src/updates/signed.ts';
import { needSpace } from '../install.ts';
import { flushFolder, isVersion, soon } from '../place.ts';
import type { Place } from '../place.ts';
import { doesNotRun, flushAll, whyNotRunning } from '../programFiles.ts';
import { unpack } from './pack.ts';

/** Where the server puts what it has downloaded. Everything in `versions` that isn't in use goes with the next update. */
export const downloadsOf = (place: Place): string => join(place.versions, 'download');
/** What the server left there. Something else in its place could hold this program up, or fill its memory. */
function readSmall(path: string, most: number): Buffer {
  const about = lstatSync(path);
  if (!about.isFile() || about.size > most) throw new Error('What was downloaded isn\'t what was signed');
  return readFileSync(path);
}
const MOST_RELEASE = 100_000;
/** Programs that look for viruses hold what has just run. */
const PATIENCE_MS = 5000;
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
  const release = readRelease(readSmall(join(from, RELEASE_FILE), MOST_RELEASE).toString('utf8'), keys);
  const pack = release.packs.get(system);
  if (release.version !== version || !pack) throw new Error(`The release has no version ${version} for ${system}`);
  const content = readSmall(join(from, pack.file), pack.size);
  if (content.length !== pack.size || sha256Of(content) !== pack.sha256) throw new Error('The pack isn\'t the one that was signed');
  needSpace(place);
  const [arriving, folder] = [join(place.versions, `${version}.arriving`), place.version(version)];
  for (const old of [arriving, folder]) rmSync(old, { recursive: true, force: true, maxRetries: 5 });
  mkdirSync(place.versions, { recursive: true });
  unpack(content, arriving);
  flushAll(arriving);
  const said = (JSON.parse(readFileSync(join(arriving, 'package.json'), 'utf8')) as { version?: unknown }).version;
  // no text
  const reason = said === version ? whyNotRunning(join(arriving, process.platform === 'win32' ? 'node.exe' : 'node'), arriving, version) : `It says that it is ${String(said)}.`;
  if (reason !== null) { rmSync(arriving, { recursive: true, force: true, maxRetries: 5 }); throw doesNotRun(reason); }
  soon(() => { renameSync(arriving, folder); }, PATIENCE_MS);
  flushFolder(place.versions);
}
