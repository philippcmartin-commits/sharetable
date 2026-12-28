import { existsSync } from 'node:fs';
import { posix } from 'node:path';
import { migrations } from '../packages/server/src/db/migrations/index.ts';
import { readChangelog, stepsIn } from '../packages/server/src/updates/changelog.ts';
import { referencePages } from './build/reference.ts';
import { isCode, projectFiles, readProject, report, root } from './files.ts';
import { README_NEEDED_FROM_FILES } from './limits.ts';

const files = projectFiles();
const problems: string[] = [];

const perFolder = new Map<string, string[]>();
for (const path of files) {
  if (!isCode(path) || !/^packages\/[^/]+\/src\//.test(path)) continue;
  const folder = posix.dirname(path);
  perFolder.set(folder, [...(perFolder.get(folder) ?? []), path]);
}
// Nobody finds a file that no guide names. It may stand in the guide of its folder or in one above it.
for (const path of files.filter((file) => /^(packages\/[^/]+\/src|tools)\/.+\.(ts|tsx|mjs)$/.test(file) && !/^tools\/(browser|load)\//.test(file) && posix.basename(file) !== 'index.ts')) {
  const top = path.split('/').slice(0, path.startsWith('tools/') ? 1 : 2).join('/');
  const guides: string[] = [];
  for (let folder = posix.dirname(path); folder.startsWith(top); folder = posix.dirname(folder)) guides.push(`${folder}/README.md`);
  if (!guides.some((guide) => files.includes(guide) && readProject(guide).includes(posix.basename(path)))) problems.push(`${path} is named in no guide. Add it to the nearest README.md`);
}
for (const [folder, inside] of perFolder) {
  // A package's src folder is described by the README of the package; small subfolders by the one above them.
  const readme = [folder, posix.dirname(folder)].map((place) => `${place}/README.md`).find((path) => files.includes(path));
  const own = files.includes(`${folder}/README.md`);
  if (inside.length >= README_NEEDED_FROM_FILES && !own && !folder.endsWith('/src') && !/\/(routes|migrations)$/.test(folder)) {
    problems.push(`${folder} has ${inside.length} code files and no README.md`);
  }
  if (own && readme) {
    const text = readProject(readme);
    for (const path of inside) {
      const name = posix.basename(path);
      // The styles of a component stand next to it and are named like it.
      if (name.endsWith('.module.css') && inside.includes(path.replace('.module.css', '.tsx'))) continue;
      if (name !== 'index.ts' && !text.includes(name)) problems.push(`${readme} does not mention ${name}`);
    }
  }
}

/** Described already, built in phase 3. */
const PLANNED = 'packages/server/src/automation';
// Paths written in code marks must exist, so the map never points to nothing.
for (const path of files.filter((file) => file.endsWith('.md'))) {
  for (const match of readProject(path).matchAll(/`((?:packages|tools|docs)\/[\w./-]+)`/g)) {
    const target = match[1] ?? '';
    if (!existsSync(root + target) && !target.startsWith(PLANNED)) problems.push(`${path} points to ${target}, which does not exist`);
  }
}
// Links between the pages for people lead somewhere. Decisions, guides and the documentation for developers.
for (const path of files.filter((file) => /^(docs\/|[A-Z]+\.md$).*/.test(file) && file.endsWith('.md'))) {
  for (const match of readProject(path).matchAll(/\]\((?!https?:|#)([^)#\s]+)(?:#[^)]*)?\)/g)) {
    if (!existsSync(root + posix.join(posix.dirname(path), match[1] ?? ''))) problems.push(`${path} links to ${match[1]}, which does not exist`);
  }
}
for (const [path, text] of referencePages()) {
  if (!files.includes(path) || readProject(path) !== text) problems.push(`${path} differs from the code. Run: node tools/build/reference.ts`);
}
// Every variable that the program reads is explained once.
const explained = readProject('docs/developers/getting-started.md');
const read = new Set(files.filter((path) => isCode(path) && /^(packages\/[^/]+\/src|tools\/build)\//.test(path)).flatMap((path) => readProject(path).match(/\bSHARETABLE_[A-Z_]+/g) ?? []));
for (const name of read) if (!explained.includes(`\`${name}\``)) problems.push(`docs/developers/getting-started.md does not explain ${name}`);
// People read this file in the app, so a line that is left out there would be missed by nobody.
try {
  const versions = readChangelog(readProject('CHANGELOG.md'));
  const { version } = JSON.parse(readProject('package.json')) as { version: string };
  const newest = versions.find((one) => one.version !== null)?.version;
  if (newest !== version) problems.push(`CHANGELOG.md has ${newest} as its newest version, and package.json has ${version}`);
  const named = stepsIn(versions);
  for (const step of named.keys()) if (!migrations.some((one) => one.version === step)) problems.push(`CHANGELOG.md names step ${step} of the database, which does not exist`);
  // Those before came with the first version, which had nothing to update.
  for (const step of migrations) if (step.version > 10 && !named.has(step.version)) problems.push(`CHANGELOG.md does not say which change brings step ${step.version} of the database (${step.name})`);
  const lines = versions.flatMap(({ version: number, sections }) => sections.flatMap((section) => section.lines.map(({ text }) => ({ text, isReleased: number !== null }))));
  for (const path of ['docs/changes/de.json', 'docs/changes/fr.json']) {
    const translated = JSON.parse(readProject(path)) as Record<string, string>;
    // What isn't released can still change, so it is translated together with the number.
    for (const { text, isReleased } of lines) if (isReleased && !translated[text]?.trim()) problems.push(`${path} lacks this line of CHANGELOG.md: ${text}`);
    for (const text of Object.keys(translated)) if (!lines.some((line) => line.text === text)) problems.push(`${path} has a line that is not in CHANGELOG.md: ${text}`);
  }
} catch (error) { problems.push(`CHANGELOG.md: ${error instanceof Error ? error.message : String(error)}`); }
report('docs', problems, `${perFolder.size} code folders`);
