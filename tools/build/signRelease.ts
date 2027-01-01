import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { RELEASE_FILE, keysIn, packName, readRelease, sha256Of } from '../../packages/server/src/updates/signed.ts';
import { readProject } from '../files.ts';
import { wasMadeHere } from './madeHere.ts';
import { USUAL_KEY, openKey } from './signingKey.ts';

/** The file that belongs to each release on GitHub, next to the packs it names (decision 040). `sign`: with the private key. */
export function signedRelease(version: string, packs: readonly { system: string; content: Buffer }[], sign: (content: Buffer) => string): string {
  const listed = Object.fromEntries(packs.map(({ system, content }) => [system, { file: packName(version, system), size: content.length, sha256: sha256Of(content) }]));
  const release = Buffer.from(JSON.stringify({ format: 1, version, packs: listed }));
  return `${JSON.stringify({ release: release.toString('base64url'), signatures: [sign(release)] })}\n`;
}

if (import.meta.main) {
  const { positionals: files, values } = parseArgs({ allowPositionals: true, options: { key: { type: 'string', default: USUAL_KEY } } });
  const manifest = JSON.parse(readProject('package.json')) as { version: string };
  const packs = files.map((file) => {
    const system = new RegExp(`^Toastable-${manifest.version.replaceAll('.', '\\.')}-([a-z0-9]+-[a-z0-9]+)\\.pack$`).exec(basename(file))?.[1];
    if (!system) throw new Error(`${file} is no pack of version ${manifest.version}`);
    const content = readFileSync(file);
    if (!wasMadeHere(content)) throw new Error(`${file} wasn't made on this computer. Packs from elsewhere are never signed. Make them with release.ts and packs.ts`);
    return { system, content };
  });
  const [first] = files;
  if (first === undefined) { console.error('node tools/build/signRelease.ts <packs>: signs all packs of this version together'); process.exit(1); }
  const key = openKey(values.key);
  const text = signedRelease(manifest.version, packs, key.sign);
  // With the keys that installations have, not with the one that was just used.
  readRelease(text, keysIn(manifest));
  const out = join(dirname(first), RELEASE_FILE);
  writeFileSync(out, text);
  console.log(`Signed: ${packs.map(({ system }) => system).join(', ')}, in ${out}`);
}
