import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { packName, sha256Of } from '../../packages/server/src/updates/signed.ts';
import { packed, unpack } from '../../packages/setup/src/arriving/pack.ts';
import { readProject, root } from '../files.ts';
import { noteMadeHere } from './madeHere.ts';
import { buildProgram } from './program.ts';

/** The program out of an archive that the makers of Node publish, if its SHA-256 stands in their list. */
export function nodeFrom(archive: Buffer, file: string, sums: string, system: string): Buffer {
  const name = new RegExp(`^(node-v26\\.\\d+\\.\\d+-${system})\\.tar\\.gz$`).exec(file)?.[1];
  if (name === undefined) throw new Error(`For ${system} this has to be node-v26.….…-${system}.tar.gz, not ${file}`);
  if (!sums.split(/\r?\n/).includes(`${sha256Of(archive)}  ${file}`)) throw new Error(`${file} isn't the one that the makers of Node have published`);
  const { status, stdout, stderr } = spawnSync('tar', ['-xzOf', '-', `${name}/bin/node`], { input: archive, maxBuffer: 400_000_000, windowsHide: true });
  if (status !== 0 || stdout.length === 0) throw new Error(`${file} can't be opened. ${String(stderr)}`);
  return stdout;
}

/** What differs between two packs, by name. Those that were tried on GitHub are compared with those that are signed. */
export function differences(one: Buffer, other: Buffer): string[] {
  const folder = mkdtempSync(join(tmpdir(), 'toastable-app-'));
  try {
    const [a, b] = [join(folder, 'a'), join(folder, 'b')];
    unpack(one, a);
    unpack(other, b);
    const names = new Set([a, b].flatMap((at) => readdirSync(at, { recursive: true }).map(String).filter((name) => statSync(join(at, name)).isFile())));
    return [...names].filter((name) => !existsSync(join(a, name)) || !existsSync(join(b, name)) || !readFileSync(join(a, name)).equals(readFileSync(join(b, name)))).sort();
  } finally { rmSync(folder, { recursive: true, force: true }); }
}

if (import.meta.main) {
  const { positionals: archives, values } = parseArgs({ allowPositionals: true, options: { sums: { type: 'string' }, tried: { type: 'string' }, out: { type: 'string', default: join(root, 'dist') } } });
  if (archives.length === 0 || !values.sums) {
    console.error('node tools/build/packs.ts --sums <SHASUMS256.txt> <archives of Node>: makes the packs for other systems here. --tried <folder>: compares them with those that were tried there');
    process.exit(1);
  }
  const { version } = JSON.parse(readProject('package.json')) as { version: string };
  const sums = readFileSync(values.sums, 'utf8');
  mkdirSync(values.out, { recursive: true });
  for (const path of archives) {
    const system = /-((?:linux|darwin)-(?:x64|arm64))\.tar\.gz$/.exec(path)?.[1];
    if (system !== 'linux-x64' && system !== 'linux-arm64' && system !== 'darwin-arm64') throw new Error(`${path} is for no system that Toastable runs on`);
    const node = nodeFrom(readFileSync(path), basename(path), sums, system);
    const folder = mkdtempSync(join(tmpdir(), 'toastable-app-'));
    try {
      await buildProgram(folder, [system], version);
      writeFileSync(join(folder, 'node'), node, { mode: 0o755 });
      const [name, pack] = [packName(version, system), packed(folder)];
      writeFileSync(join(values.out, name), pack);
      noteMadeHere(pack);
      const different = values.tried === undefined ? null : differences(pack, readFileSync(join(values.tried, name)));
      console.log(`${join(values.out, name)}${different === null ? '' : different.length === 0 ? ', the same as the one that was tried' : `, NOT the same as the one that was tried: ${different.join(', ')}`}`);
    } finally { rmSync(folder, { recursive: true, force: true }); }
  }
}
