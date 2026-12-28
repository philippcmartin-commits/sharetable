import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { basename } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import { NEWS_TITLES, readChangelog } from '../../packages/server/src/updates/changelog.ts';
import { readProject } from '../files.ts';

/** What people read at a version on GitHub. The app of somebody with an older version shows it too, and takes "### Security" as the mark for security repairs. */
export function notesFor(changelog: string, version: string): string {
  const all = readChangelog(changelog);
  const found = all.find((one) => one.version === version);
  if (!found) throw new Error(`CHANGELOG.md has no version ${version}. It has ${all.flatMap((one) => one.version ?? []).join(', ')}.`);
  const steps = found.sections.flatMap(({ lines }) => lines.flatMap(({ step }) => step ?? []));
  return [
    ...found.sections.map(({ kind, lines }) => `### ${NEWS_TITLES[kind]}\n\n${lines.map(({ text, step }) => `- ${text}${step === null ? '' : ` (step ${step})`}`).join('\n')}\n`),
    ...(steps.length > 0 ? ['This version changes the database when it starts for the first time. The installer keeps a copy from before; without that copy there is no way back to an older version.\n'] : []),
  ].join('\n');
}

/** As `sha256sum -c` reads it. Two files with the same name could not be told apart. */
export async function sumsOf(paths: readonly string[]): Promise<string> {
  const names = paths.map((path) => basename(path));
  const twice = names.find((name, index) => names.indexOf(name) !== index);
  if (twice !== undefined) throw new Error(`Two files are called ${twice}`);
  const lines: string[] = [];
  for (const [index, path] of paths.entries()) {
    const hash = createHash('sha256');
    await pipeline(createReadStream(path), hash);
    lines.push(`${hash.digest('hex')}  ${names[index]}\n`);
  }
  return lines.join('');
}

if (import.meta.main) {
  const { positionals: [version, ...files] } = parseArgs({ allowPositionals: true });
  if (version === undefined) {
    console.error('node tools/build/notes.ts <version> [files]: the text for the release, and below it the SHA-256 sums of the files');
    process.exit(1);
  }
  const sums = await sumsOf(files);
  console.log(notesFor(readProject('CHANGELOG.md'), version) + (sums ? `\n### SHA-256\n\n\`\`\`\n${sums}\`\`\`` : ''));
}
