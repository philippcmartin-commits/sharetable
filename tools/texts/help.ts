import { createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { projectFiles, readProject, root } from '../files.ts';
import { TRANSLATED } from './lists.ts';

/** The texts of the help. English stands in the folder itself, every other language in a folder of its own below it. */
const FOLDER = 'packages/web/src/help/topics/';
const LAST_LINE = /\n<!-- from ([0-9a-f]{12}) -->\n?$/;
/** Says which English text a translation was made from. */
const sumOf = (english: string): string => createHash('sha256').update(english.replaceAll('\r\n', '\n')).digest('hex').slice(0, 12);
const inFolder = (folder: string): string[] => projectFiles().flatMap((path) => (path.startsWith(folder) && /^[\w-]+\.md$/.test(path.slice(folder.length)) ? [path.slice(folder.length, -3)] : []));

/** Every topic is there in every language, and nobody forgets the translations of a text that changed. */
export function helpProblems(): string[] {
  const topics = inFolder(FOLDER);
  return TRANSLATED.flatMap((language) => {
    const folder = `${FOLDER}${language}/`;
    const there = new Set(inFolder(folder));
    return [
      ...topics.flatMap((id) => {
        if (!there.has(id)) return [`${folder}${id}.md is missing`];
        if (LAST_LINE.exec(readProject(`${folder}${id}.md`))?.[1] === sumOf(readProject(`${FOLDER}${id}.md`))) return [];
        return [`${folder}${id}.md was made from another text than ${FOLDER}${id}.md has now. Make it fit, then: node tools/build/words.ts --help-seen ${id}`];
      }),
      ...[...there].filter((id) => !topics.includes(id)).map((id) => `${folder}${id}.md belongs to no topic`),
    ];
  });
}
/** Somebody looked at the translations of this topic, and they fit the English text as it is now. */
export function helpSeen(id: string): string[] {
  if (!inFolder(FOLDER).includes(id)) throw new Error(`${FOLDER}${id}.md does not exist`);
  const sum = sumOf(readProject(`${FOLDER}${id}.md`));
  return TRANSLATED.map((language) => `${FOLDER}${language}/${id}.md`).filter((path) => existsSync(root + path)).map((path) => {
    writeFileSync(root + path, `${readProject(path).replace(LAST_LINE, '').trimEnd()}\n\n<!-- from ${sum} -->\n`);
    return path;
  });
}
